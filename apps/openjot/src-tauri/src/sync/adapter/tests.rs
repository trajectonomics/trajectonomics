//! The adapter's flow tests (`docs/sync-adapter.md`, "Tests"): two phones over two in-memory databases and one in-memory relay.
//! Each phone reaches the relay through a `Port`: the account's calls over the shared `TestRelay`, with the account's id as
//! the author of its pushes. No test touches the network.

use std::future::Future;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use chrono::{Local, NaiveDate};
use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::db::{init_db, post_due_recurring, recurring_posting_id, upsert_record};
use crate::sync::adapter::commands::{self, HeldBy, KeystoreReply, Status, TurnOnReply};
use crate::sync::adapter::keys::Blob;
use crate::sync::adapter::relay::{
    Failure, HttpRelay, LogEnvelope, LogPage, Me, RelayPort, Reply, origin_of,
};
use crate::sync::adapter::{OsRandom, Session, SyncedSpace, store};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::test_relay::{Refusal, TestRelay};
use crate::sync::engine::{EngineState, Env, setup};
use crate::wallet::{reconcile_balance, slot_balance};

const ORIGIN: &str = "https://relay.test";
const TOKEN: &str = "relay-token";
const PASSWORD: &str = "correct horse battery";
const ACCOUNT: &str = "acct_owner";
/// A memo and an amount a test must find nowhere the relay keeps.
const MEMO: &str = "a memo the relay must not read";
const AMOUNT: &str = "987.65";

/// The records one phone starts with: an account, a category, a tag and one spending record with a memo and an amount.
const BOOKS: &str = "
INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
  VALUES ('bank_test', 'Test Bank', 'ธนาคารทดสอบ', 'bank', '999', '#111111', 1, 1);
INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
  VALUES ('cat_test', 'Test cat', 'หมวดทดสอบ', 'spending', 'x', '#222222', 0, 3, 0);
INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_test', 'Trip', '#555555', 0, 0);
INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
    payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
  VALUES ('rec_spend', 'spending', 98765, 'THB', '2026-01-02', '12:30', 'bank_test', 'cat_test', 'Shop', 'shop',
    'a memo the relay must not read', 'manual', 'ok', 1, 1, '2026-01-02T05:30:00.000Z', '2026-01-02T05:30:00.000Z');
";

/// Thirty tags of their own, so one author's few changes stay under the hold rule (a fifth of the records a phone holds).
fn padding() -> String {
    (0..30)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_p{i:02}', 'Pad {i}', '#999999', 0, 0);\n")
        })
        .collect()
}

/// The SQL that reads the test's rows, one line each, in a fixed order, so two phones can be compared.
const SNAPSHOT: &str = "
SELECT 'tag|' || id || '|' || name FROM tags WHERE id = 'tag_test' OR id LIKE 'tag_h%'
UNION ALL SELECT 'account|' || id || '|' || name_en FROM accounts WHERE id = 'bank_test'
UNION ALL SELECT 'category|' || id || '|' || name_en FROM categories WHERE id = 'cat_test'
UNION ALL SELECT 'record|' || id || '|' || COALESCE(note, '') || '|' || CAST(amount_satang AS TEXT)
  FROM records WHERE id LIKE 'rec_%'
ORDER BY 1";

fn block_on<F: Future>(future: F) -> F::Output {
    tauri::async_runtime::block_on(future)
}

fn snapshot(conn: &Connection) -> Vec<String> {
    let mut statement = conn.prepare(SNAPSHOT).unwrap();
    statement
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn contains(haystack: &[u8], needle: &str) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle.as_bytes())
}

/// One phone's view of the relay: the account's calls over the shared in-memory relay.
struct Port {
    relay: Arc<Mutex<TestRelay>>,
    account: String,
    /// How many of this phone's next pushes the relay refuses as stale, before it takes them.
    stale_pushes: Mutex<u32>,
    /// When set, the next push panics before the relay sees it: the app is killed during the push.
    kill_on_push: Mutex<bool>,
    /// When set, the relay is replaced by this copy right after the next push is stored, so the push is answered under
    /// another generation by a copy that may not hold it (a relay restored from a backup while the run was in flight).
    restore_after_push: Mutex<Option<TestRelay>>,
    /// Every call this phone makes, by name, in order. A test reads it to see which calls a refusal allowed.
    calls: Mutex<Vec<&'static str>>,
    /// When set, the relay holds the account's keys back: `GET /v1/me` answers no keys and `keys_held`, until a bundle is put.
    holding: Mutex<bool>,
    /// When set, the next `PUT /v1/me/keys` fails with this, and the relay keeps the bundle it had.
    put_failure: Mutex<Option<Failure>>,
    /// When set, the next `POST /v1/spaces` fails with this, and the relay keeps no space.
    create_space_failure: Mutex<Option<Failure>>,
    /// When set, the next `GET /v1/me` fails with this: the phone cannot reach the relay for its account step.
    me_failure: Mutex<Option<Failure>>,
    /// When set, the next `POST /v1/spaces` first puts this bundle on the relay: another phone's turn-on that lands between
    /// this call's `PUT /v1/me/keys` and its create.
    replace_bundle_on_create: Mutex<Option<Value>>,
    /// When set, a successful `POST /v1/spaces` makes the next `GET /v1/me` fail with this: the turn-on's read-back is lost.
    me_failure_after_create: Mutex<Option<Failure>>,
}

impl Port {
    fn note(&self, call: &'static str) {
        self.calls.lock().unwrap().push(call);
    }

    fn with<T>(&self, call: impl FnOnce(&mut TestRelay) -> T) -> T {
        call(&mut *self.relay.lock().unwrap())
    }

    fn generation_now(&self) -> Option<String> {
        let generation = self.with(|relay| relay.generation());
        (!generation.is_empty()).then_some(generation)
    }
}

impl RelayPort for Port {
    async fn me(&self) -> Result<Reply<Me>, Failure> {
        self.note("me");
        if let Some(failure) = self.me_failure.lock().unwrap().take() {
            return Err(failure);
        }
        let holding = *self.holding.lock().unwrap();
        let (keys, spaces) = self.with(|relay| {
            let bundle = relay.bundle();
            let keys = (!bundle.is_null()).then_some(bundle);
            (keys, relay.space_id().into_iter().collect::<Vec<String>>())
        });
        Ok(Reply {
            body: Me {
                account_id: self.account.clone(),
                keys: if holding { None } else { keys },
                keys_held: holding,
                spaces,
            },
            // The real relay stamps `Sync-Generation` on its space calls only (`apps/relay/src/core/handle.ts`), not on `me`.
            generation: None,
        })
    }

    async fn put_keys(&self, bundle: &Value) -> Result<Reply<()>, Failure> {
        self.note("put_keys");
        if let Some(failure) = self.put_failure.lock().unwrap().take() {
            return Err(failure);
        }
        self.with(|relay| relay.put_bundle(bundle));
        *self.holding.lock().unwrap() = false;
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn create_space(&self, body: &Value) -> Result<Reply<()>, Failure> {
        self.note("create_space");
        if let Some(failure) = self.create_space_failure.lock().unwrap().take() {
            return Err(failure);
        }
        if let Some(bundle) = self.replace_bundle_on_create.lock().unwrap().take() {
            self.with(|relay| relay.put_bundle(&bundle));
        }
        self.with(|relay| relay.create_space(body))
            .map_err(|_| Failure::Refused("relay-refused"))?;
        if let Some(failure) = self.me_failure_after_create.lock().unwrap().take() {
            *self.me_failure.lock().unwrap() = Some(failure);
        }
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn read_log(&self, _space: &str, after: Option<i64>) -> Result<Reply<LogPage>, Failure> {
        self.note("read_log");
        let (log, envelopes) = self.with(|relay| (relay.log(), relay.envelopes_of(&self.account)));
        let entries: Vec<JsonValue> = log
            .iter()
            .map(from_serde)
            .filter(|entry| {
                let n = match entry.get("n") {
                    Some(JsonValue::Int(n)) => *n,
                    _ => 0,
                };
                after.is_none_or(|from| n > from)
            })
            .collect();
        let envelopes = envelopes
            .into_iter()
            .map(|envelope| LogEnvelope {
                recipient: envelope.recipient,
                epoch: envelope.epoch,
                sealed: envelope.sealed,
            })
            .collect();
        Ok(Reply {
            body: LogPage {
                entries,
                envelopes,
                more: false,
                notice: None,
            },
            generation: self.generation_now(),
        })
    }

    async fn append_log(&self, _space: &str, body: &Value) -> Result<Reply<()>, Failure> {
        self.note("append_log");
        self.with(|relay| relay.append_log(body))
            .map_err(|_| Failure::Refused("relay-refused"))?;
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn pull(
        &self,
        _space: &str,
        cursor: i64,
        limit: usize,
    ) -> Result<Reply<JsonValue>, Failure> {
        self.note("pull");
        let page = self.with(|relay| relay.pull(cursor, limit));
        Ok(Reply {
            body: from_serde(&page),
            generation: self.generation_now(),
        })
    }

    async fn push(&self, _space: &str, body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
        self.note("push");
        if std::mem::take(&mut *self.kill_on_push.lock().unwrap()) {
            panic!("the app was killed during the push");
        }
        {
            let mut stale = self.stale_pushes.lock().unwrap();
            if *stale > 0 {
                *stale -= 1;
                // The relay names one of the batch's own blind ids as stale, as it does for a real 409.
                let blind = body["changes"][0]["blind_id"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string();
                return Err(Failure::Stale(vec![blind]));
            }
        }
        match self.with(|relay| relay.push(&self.account, body)) {
            Ok(seqs) => {
                if let Some(copy) = self.restore_after_push.lock().unwrap().take() {
                    self.with(|relay| *relay = copy);
                }
                Ok(Reply {
                    body: seqs,
                    generation: self.generation_now(),
                })
            }
            Err(Refusal::Stale(ids)) => Err(Failure::Stale(ids)),
            Err(Refusal::Malformed(_)) => Err(Failure::Refused("relay-refused")),
        }
    }
}

/// One phone: its database, its open session if any, the code of a run that dropped its session, and its port onto the
/// shared relay.
struct Phone {
    db: Mutex<Connection>,
    slot: Option<Session>,
    lost: Option<&'static str>,
    port: Port,
}

impl Phone {
    fn new(relay: &Arc<Mutex<TestRelay>>, account: &str) -> Self {
        Phone {
            db: Mutex::new(init_db(Path::new(":memory:")).expect("an in-memory database")),
            slot: None,
            lost: None,
            port: Port {
                relay: Arc::clone(relay),
                account: account.to_string(),
                stale_pushes: Mutex::new(0),
                kill_on_push: Mutex::new(false),
                restore_after_push: Mutex::new(None),
                calls: Mutex::new(Vec::new()),
                holding: Mutex::new(false),
                put_failure: Mutex::new(None),
                create_space_failure: Mutex::new(None),
                me_failure: Mutex::new(None),
                replace_bundle_on_create: Mutex::new(None),
                me_failure_after_create: Mutex::new(None),
            },
        }
    }

    fn conn(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap()
    }

    fn status(&self) -> Status {
        commands::status_of(&self.db, self.slot.as_ref(), self.lost).expect("a status")
    }

    /// One run, settled as `sync_now` settles it. It gives what the run left.
    fn sync(&mut self) -> commands::RunOutcome {
        let session = self.slot.as_mut().expect("the phone has its keys open");
        let outcome = block_on(commands::run_sync(&self.db, None, session, &self.port));
        commands::settle_run(&mut self.slot, &mut self.lost, outcome.lost);
        outcome
    }

    /// One decision, settled as `sync_decide_hold` settles it. It gives what the run left.
    fn decide(&mut self, approve: bool) -> commands::RunOutcome {
        let session = self.slot.as_mut().expect("the phone has its keys open");
        let outcome = block_on(commands::run_decide(
            &self.db, None, session, &self.port, approve,
        ));
        commands::settle_run(&mut self.slot, &mut self.lost, outcome.lost);
        outcome
    }
}

#[test]
fn the_keys_replies_do_not_print_their_secrets() {
    let turned_on = commands::TurnOnReply {
        recovery_key: "recovery-secret-7f3a".to_string(),
        keystore_blob: "blob-secret-9c1e".to_string(),
    };
    let added = commands::KeystoreReply {
        keystore_blob: "blob-secret-9c1e".to_string(),
    };
    for shown in [format!("{turned_on:?}"), format!("{added:?}")] {
        assert!(shown.contains("<redacted>"), "{shown}");
        assert!(!shown.contains("secret"), "{shown}");
    }
}

#[test]
fn a_store_that_cannot_be_written_or_read_back_drops_the_session_as_locked() {
    let relay = shared_relay();
    let mut phone = Phone::new(&relay, ACCOUNT);
    turn_on(&mut phone);
    // The saved state no longer parses, so a failed commit cannot reload the state it holds.
    phone
        .conn()
        .execute("UPDATE sync_spaces SET engine_json = 'not json'", [])
        .unwrap();
    // Every write of the state fails, so the run's commit fails.
    phone
        .conn()
        .execute_batch(
            "CREATE TRIGGER refuse_state_insert BEFORE INSERT ON sync_spaces
               BEGIN SELECT RAISE(ABORT, 'simulated store failure'); END;
             CREATE TRIGGER refuse_state_update BEFORE UPDATE ON sync_spaces
               BEGIN SELECT RAISE(ABORT, 'simulated store failure'); END;",
        )
        .unwrap();
    phone.sync();
    assert!(phone.slot.is_none(), "the session is dropped");
    assert_eq!(phone.lost, Some("store-failed"));
    let status = phone.status();
    assert_eq!(status.state, "locked");
    assert_eq!(status.problem.as_deref(), Some("store-failed"));
}

fn shared_relay() -> Arc<Mutex<TestRelay>> {
    Arc::new(Mutex::new(TestRelay::default()))
}

fn turn_on(phone: &mut Phone) -> TurnOnReply {
    block_on(commands::turn_on(
        &phone.db,
        &mut phone.slot,
        &phone.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .expect("the account turns Sync on")
}

fn add_phone(phone: &mut Phone) -> KeystoreReply {
    block_on(commands::add_phone(
        &phone.db,
        &mut phone.slot,
        &phone.port,
        ORIGIN,
        Some(TOKEN),
        Some(PASSWORD),
        None,
    ))
    .expect("the phone joins the account")
}

/// Two phones of one account: A has the books and turns Sync on, B adds itself, and both sync once.
fn two_phones() -> (Arc<Mutex<TestRelay>>, Phone, Phone) {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    a.conn().execute_batch(&padding()).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    (relay, a, b)
}

#[test]
fn two_phones_round_trip_the_records_through_the_relay() {
    let (_relay, a, b) = two_phones();
    assert_eq!(a.status().state, "idle");
    assert_eq!(b.status().state, "idle");
    let on_a = snapshot(&a.conn());
    assert!(on_a.contains(&"tag|tag_test|Trip".to_string()), "{on_a:?}");
    assert!(
        on_a.iter().any(|row| row.starts_with("record|rec_spend|")),
        "{on_a:?}"
    );
    assert_eq!(snapshot(&b.conn()), on_a);
}

#[test]
fn edits_on_both_phones_converge() {
    let (_relay, mut a, mut b) = two_phones();
    // Different fields of the books: both edits survive on both phones.
    a.conn()
        .execute("UPDATE tags SET name = 'Trips' WHERE id = 'tag_test'", [])
        .unwrap();
    b.conn()
        .execute(
            "UPDATE records SET note = 'lunch on B' WHERE id = 'rec_spend'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    a.sync();
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
    let both = snapshot(&b.conn());
    assert!(both.contains(&"tag|tag_test|Trips".to_string()), "{both:?}");
    assert!(
        both.iter()
            .any(|row| row.starts_with("record|rec_spend|lunch on B|")),
        "{both:?}"
    );
    // The same field, edited on both phones: one value wins, and both phones end with it.
    a.conn()
        .execute(
            "UPDATE records SET note = 'from A' WHERE id = 'rec_spend'",
            [],
        )
        .unwrap();
    b.conn()
        .execute(
            "UPDATE records SET note = 'from B' WHERE id = 'rec_spend'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    a.sync();
    b.sync();
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
    assert_eq!(a.status().state, "idle");
    assert_eq!(b.status().state, "idle");
}

#[test]
fn a_stale_push_is_pulled_and_pushed_again_in_the_same_run() {
    let (_relay, _a, mut b) = two_phones();
    *b.port.stale_pushes.lock().unwrap() = 1;
    b.conn()
        .execute("UPDATE tags SET name = 'Trip B' WHERE id = 'tag_test'", [])
        .unwrap();
    b.sync();
    assert_eq!(
        *b.port.stale_pushes.lock().unwrap(),
        0,
        "the relay refused one push as stale"
    );
    let status = b.status();
    assert_eq!(status.state, "idle", "{status:?}");
    // The retried push took the edit, so nothing is left unpushed.
    assert_eq!(dirty_records(&b), 0, "{}", dirty_keys(&b));
}

/// The records a phone's engine holds dirty: edits its relay does not hold yet.
fn dirty_records(phone: &Phone) -> usize {
    let state: serde_json::Value = serde_json::from_str(&engine_json(phone)).unwrap();
    state["dirty"].as_array().map_or(0, Vec::len)
}

/// The other phone receives the stale push's edit. The two phones' seeds carry the same floor clock (the zero clock, ADR 0023),
/// so the other phone takes the edit and holds nothing.
#[test]
fn a_stale_push_reaches_the_other_phone() {
    let (_relay, mut a, mut b) = two_phones();
    *b.port.stale_pushes.lock().unwrap() = 1;
    b.conn()
        .execute("UPDATE tags SET name = 'Trip B' WHERE id = 'tag_test'", [])
        .unwrap();
    b.sync();
    a.sync();
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
    assert!(snapshot(&a.conn()).contains(&"tag|tag_test|Trip B".to_string()));
}

/// A push answered under another generation by a restored copy that lacks it: the reply is not taken as an accepted push
/// (the batch is aborted, and the records stay dirty), so the edit is pushed again and reaches the other phone. Taken as
/// accepted, the edit would be lost, because the copy never stored it.
#[test]
fn a_push_answered_by_another_generation_is_pushed_again_and_reaches_the_other_phone() {
    let (relay, mut a, mut b) = two_phones();
    let backup = relay.lock().unwrap().clone();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Trip A changed' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    *a.port.restore_after_push.lock().unwrap() = Some(backup.restored_as(RESTORED_GENERATION));
    a.sync();
    // The reply is an abort of the batch, not a push the engine can take as accepted, so the run is not a problem.
    assert_eq!(a.status().state, "idle", "{:?}", a.status());
    b.sync();
    a.sync();
    b.sync();
    assert_eq!(
        dirty_records(&a),
        0,
        "nothing is left unpushed: {}",
        dirty_keys(&a)
    );
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
    assert!(
        snapshot(&b.conn()).contains(&"tag|tag_test|Trip A changed".to_string()),
        "the edit reached the other phone: {:?}",
        snapshot(&b.conn())
    );
}

/// A monthly ฿5,000 cash rent whose next posting is due on `due`.
fn add_rent_rule(phone: &Phone, due: NaiveDate) {
    phone
        .conn()
        .execute(
            "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw, tag_ids, frequency,
                next_run_date, active, counts_as_income)
             VALUES ('rule_rent', 'spending', 500000, 'cash', 'Landlord', '[]', 'monthly', ?1, 1, 1)",
            params![due.to_string()],
        )
        .unwrap();
}

/// The phone posts the rent due today, then the person checks the cash balance at ฿10,000. Gives the posting's id.
fn rent_then_balance_check(phone: &Phone) -> String {
    let today = Local::now().date_naive();
    add_rent_rule(phone, today);
    let conn = phone.conn();
    assert_eq!(post_due_recurring(&conn, today).unwrap(), 1, "one posting");
    let check = serde_json::from_value(json!({
        "accountId": "cash",
        "actualSatang": 1_000_000,
        "localDate": today.to_string(),
    }))
    .unwrap();
    reconcile_balance(&conn, &check).unwrap();
    recurring_posting_id("rule_rent", today)
}

/// The cash wallet's balance as the app shows it, which `wallet::counts_from` decides.
fn cash(phone: &Phone) -> Option<i64> {
    slot_balance(&phone.conn(), "cash", None)
        .unwrap()
        .balance_satang
}

fn review_flags(phone: &Phone) -> i64 {
    phone
        .conn()
        .query_row(
            "SELECT COUNT(*) FROM sync_review WHERE record_type <> 'sync.device'",
            [],
            |row| row.get(0),
        )
        .unwrap()
}

fn created_at(phone: &Phone, id: &str) -> String {
    phone
        .conn()
        .query_row(
            "SELECT created_at FROM records WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .unwrap()
}

/// A moment, so that what happens next is stamped a later millisecond.
fn tick() {
    std::thread::sleep(std::time::Duration::from_millis(5));
}

#[test]
fn a_received_recurring_posting_stays_before_the_balance_check_that_followed_it() {
    let (_relay, mut a, mut b) = two_phones();
    let id = rent_then_balance_check(&a);
    tick();
    a.sync();
    b.sync();
    assert_eq!(cash(&a), Some(1_000_000), "phone A");
    assert_eq!(cash(&b), Some(1_000_000), "phone B");
    assert_eq!(created_at(&b, &id), created_at(&a, &id));
}

#[test]
fn a_recurring_posting_edited_after_the_balance_check_stays_before_it_on_the_other_phone() {
    let (_relay, mut a, mut b) = two_phones();
    let id = rent_then_balance_check(&a);
    tick();
    let edit = serde_json::from_value(json!({
        "id": id,
        "kind": "spending",
        "amountSatang": 500_000,
        "localDate": Local::now().date_naive().to_string(),
        "accountId": "cash",
        "payeeRaw": "Landlord",
        "note": "edited after the check",
        "tagIds": [],
    }))
    .unwrap();
    upsert_record(&a.conn(), &edit).unwrap();
    tick();
    a.sync();
    b.sync();
    let note: String = b
        .conn()
        .query_row(
            "SELECT note FROM records WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(note, "edited after the check", "the edit reached B");
    assert_eq!(cash(&a), Some(1_000_000), "phone A");
    assert_eq!(cash(&b), Some(1_000_000), "phone B");
}

/// Both phones post the same due rule and stamp the same zero-clock `created_at`, the due day's start (ADR 0009). Neither
/// is flagged, neither row changes, and neither phone is left with something to push.
#[test]
fn two_phones_that_post_the_same_rent_settle_with_no_flag_and_nothing_to_push() {
    let (_relay, mut a, mut b) = two_phones();
    let today = Local::now().date_naive();
    add_rent_rule(&a, today);
    a.sync();
    b.sync();
    let id = recurring_posting_id("rule_rent", today);
    assert_eq!(post_due_recurring(&a.conn(), today).unwrap(), 1);
    tick();
    assert_eq!(post_due_recurring(&b.conn(), today).unwrap(), 1);
    let own = (created_at(&a, &id), created_at(&b, &id));
    for _ in 0..2 {
        a.sync();
        b.sync();
    }
    assert_eq!((created_at(&a, &id), created_at(&b, &id)), own);
    assert_eq!((review_flags(&a), review_flags(&b)), (0, 0));
    assert_eq!(dirty_records(&a), 0, "{}", dirty_keys(&a));
    assert_eq!(dirty_records(&b), 0, "{}", dirty_keys(&b));
}

/// A balance check of the cash wallet at `actual_satang` on `day`, made now.
fn check_cash(phone: &Phone, day: NaiveDate, actual_satang: i64) {
    let check = serde_json::from_value(json!({
        "accountId": "cash",
        "actualSatang": actual_satang,
        "localDate": day.to_string(),
    }))
    .unwrap();
    reconcile_balance(&phone.conn(), &check).unwrap();
}

/// A posts the due rent, then the person checks the cash wallet at ฿10,000. B has not synced, so it posts the same rent
/// itself, a few milliseconds later. Both phones date the posting the due day's start, so neither counts the rent against
/// the check: both show ฿10,000, nothing is flagged, and a further run pushes nothing.
#[test]
fn two_phones_that_post_the_due_rent_around_a_balance_check_agree_on_the_balance() {
    let (relay, mut a, mut b) = two_phones();
    let today = Local::now().date_naive();
    add_rent_rule(&a, today);
    a.sync();
    b.sync();
    let id = recurring_posting_id("rule_rent", today);
    assert_eq!(
        post_due_recurring(&a.conn(), today).unwrap(),
        1,
        "A posts the rent"
    );
    check_cash(&a, today, 1_000_000);
    tick();
    assert_eq!(
        post_due_recurring(&b.conn(), today).unwrap(),
        1,
        "B posts the same rent itself"
    );
    a.sync();
    b.sync();
    a.sync();
    b.sync();
    assert_eq!(cash(&a), Some(1_000_000), "phone A");
    assert_eq!(cash(&b), Some(1_000_000), "phone B");
    // Each phone's own `sync.device` row (reason `unmapped`) is not a flag on a record, and `review_flags` leaves it out.
    assert_eq!(
        (review_flags(&a), review_flags(&b)),
        (0, 0),
        "nothing is flagged"
    );
    let pushed = relay.lock().unwrap().log().len();
    a.sync();
    b.sync();
    assert_eq!(
        relay.lock().unwrap().log().len(),
        pushed,
        "a further run pushes nothing"
    );
    assert_eq!(
        (dirty_records(&a), dirty_records(&b)),
        (0, 0),
        "nothing is left to push"
    );
    assert_eq!(
        created_at(&a, &id),
        created_at(&b, &id),
        "both phones date the posting alike"
    );
}

#[test]
fn a_hold_is_counted_per_author_and_a_deny_clears_it() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    let fifty_tags: String = (0..50)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h{i:02}', 'Holiday {i}', '#777777', 0, 0);\n")
        })
        .collect();
    a.conn().execute_batch(BOOKS).unwrap();
    a.conn().execute_batch(&fifty_tags).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    // B's first pull holds nothing, so it takes the fifty tags as they are.
    b.sync();
    // Every one of the fifty is renamed: more than a fifth of what B holds, from one author.
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Renamed ' || id WHERE id LIKE 'tag_h%'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    let held = b.status();
    assert_eq!(held.state, "held", "{held:?}");
    assert_eq!(
        held.held,
        vec![HeldBy {
            author: ACCOUNT.to_string(),
            count: 50,
            deleted: 0,
        }]
    );
    let json = serde_json::to_string(&held).unwrap();
    assert!(!json.contains("Renamed"), "a hold shows no record: {json}");
    assert!(snapshot(&b.conn()).contains(&"tag|tag_h00|Holiday 0".to_string()));
    // The person denies: B keeps its own versions, and the held changes are gone.
    let session = b.slot.as_mut().expect("B has its keys open");
    block_on(commands::run_decide(&b.db, None, session, &b.port, false));
    let after = b.status();
    assert_eq!(after.state, "idle", "{after:?}");
    assert!(after.held.is_empty(), "{after:?}");
}

/// Two phones, with B holding the fifty renames A made: B's first pull took the fifty tags, then A renamed every one, and
/// B's next pull held the renames.
fn held_renames() -> (Arc<Mutex<TestRelay>>, Phone, Phone) {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    let fifty_tags: String = (0..50)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h{i:02}', 'Holiday {i}', '#777777', 0, 0);\n")
        })
        .collect();
    a.conn().execute_batch(BOOKS).unwrap();
    a.conn().execute_batch(&fifty_tags).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Renamed ' || id WHERE id LIKE 'tag_h%'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    assert_eq!(b.status().state, "held", "{:?}", b.status());
    (relay, a, b)
}

/// An approve made while the relay cannot be reached is kept on the phone: the account step is the only part that needs the
/// relay, so the next run settles the sync.
#[test]
fn an_approve_made_while_the_relay_is_unreachable_is_kept_and_the_next_run_settles_it() {
    let (_relay, mut a, mut b) = held_renames();
    *b.port.me_failure.lock().unwrap() = Some(Failure::Unreachable);
    b.decide(true);
    let offline = b.status();
    assert_eq!(offline.state, "problem", "{offline:?}");
    assert_eq!(
        offline.problem.as_deref(),
        Some("relay-unreachable"),
        "{offline:?}"
    );
    assert!(
        offline.held.is_empty(),
        "the decision cleared the hold: {offline:?}"
    );
    assert!(
        snapshot(&b.conn()).contains(&"tag|tag_h00|Renamed tag_h00".to_string()),
        "the approved change is on the phone: {:?}",
        snapshot(&b.conn())
    );
    // The relay is back: the next run settles the sync, and nothing is left to push.
    b.sync();
    assert_eq!(b.status().state, "idle", "{:?}", b.status());
    assert_eq!(dirty_records(&b), 0, "{}", dirty_keys(&b));
    a.sync();
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
}

/// A deny made while the relay cannot be reached keeps the phone's own versions to push, and the next run pushes them.
#[test]
fn a_deny_made_while_the_relay_is_unreachable_is_kept_and_the_next_run_pushes_the_phones_versions()
{
    let (_relay, mut a, mut b) = held_renames();
    *b.port.me_failure.lock().unwrap() = Some(Failure::Unreachable);
    b.decide(false);
    let offline = b.status();
    assert_eq!(offline.state, "problem", "{offline:?}");
    assert_eq!(
        offline.problem.as_deref(),
        Some("relay-unreachable"),
        "{offline:?}"
    );
    assert!(
        offline.held.is_empty(),
        "the decision cleared the hold: {offline:?}"
    );
    assert!(
        snapshot(&b.conn()).contains(&"tag|tag_h00|Holiday 0".to_string()),
        "the phone keeps its own name: {:?}",
        snapshot(&b.conn())
    );
    assert!(
        dirty_records(&b) > 0,
        "the phone's versions wait to be pushed: {}",
        dirty_keys(&b)
    );
    // The relay is back: the next run pushes the phone's versions, and A takes them.
    b.sync();
    assert_eq!(b.status().state, "idle", "{:?}", b.status());
    assert_eq!(dirty_records(&b), 0, "{}", dirty_keys(&b));
    a.sync();
    assert!(
        snapshot(&a.conn()).contains(&"tag|tag_h00|Holiday 0".to_string()),
        "A takes the phone's versions: {:?}",
        snapshot(&a.conn())
    );
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
}

/// A run that stops at the account step does not show the warnings the last run left, for either kind of run.
#[test]
fn a_run_that_fails_at_the_account_step_reports_no_warning_of_an_earlier_run() {
    let (_relay, _a, mut b) = two_phones();
    b.slot
        .as_mut()
        .expect("B has its keys open")
        .warnings
        .push("too-large".to_string());
    *b.port.me_failure.lock().unwrap() = Some(Failure::Unreachable);
    b.sync();
    let stopped = b.status();
    assert_eq!(
        stopped.problem.as_deref(),
        Some("relay-unreachable"),
        "{stopped:?}"
    );
    assert!(stopped.warnings.is_empty(), "{stopped:?}");
    b.slot
        .as_mut()
        .expect("B has its keys open")
        .warnings
        .push("too-large".to_string());
    *b.port.me_failure.lock().unwrap() = Some(Failure::Unreachable);
    b.decide(true);
    let decided = b.status();
    assert_eq!(
        decided.problem.as_deref(),
        Some("relay-unreachable"),
        "{decided:?}"
    );
    assert!(decided.warnings.is_empty(), "{decided:?}");
}

#[test]
fn turning_off_keeps_the_data_and_drops_the_keys() {
    let (_relay, _a, mut b) = two_phones();
    let before = snapshot(&b.conn());
    commands::turn_off(&b.db, &mut b.slot).unwrap();
    assert_eq!(b.status().state, "off");
    assert_eq!(snapshot(&b.conn()), before);
    assert!(store::load(&b.conn()).unwrap().is_none());
}

#[test]
fn a_failed_commit_after_an_apply_leaves_the_rows_and_the_state_as_they_were() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    // The state that carries the spending record cannot be saved on B. That is the commit of the apply that wrote it, so the
    // apply's rows roll back with it. A constraint on the record itself would be held, not a failed commit.
    b.conn()
        .execute_batch(
            "CREATE TRIGGER refuse_state BEFORE UPDATE ON sync_spaces
               WHEN NEW.engine_json LIKE '%rec_spend%'
             BEGIN SELECT RAISE(ABORT, 'refused by the test'); END;",
        )
        .unwrap();
    b.sync();
    let failed = b.status();
    assert_eq!(failed.state, "problem", "{failed:?}");
    assert_eq!(failed.problem.as_deref(), Some("store-failed"));
    assert!(
        !snapshot(&b.conn())
            .iter()
            .any(|row| row.starts_with("record|rec_spend|")),
        "the apply rolled back"
    );
    // The saved state is the state the phone runs on: the cursor did not run ahead of the rows.
    let saved: EngineState = serde_json::from_str(&engine_json(&b)).unwrap();
    assert_eq!(
        saved.highest_seq,
        b.slot.as_ref().unwrap().ledger().unwrap().state.highest_seq
    );
    // The refusal is lifted: the next run brings the same rows as A.
    b.conn().execute_batch("DROP TRIGGER refuse_state").unwrap();
    b.sync();
    assert_eq!(b.status().state, "idle");
    assert_eq!(snapshot(&b.conn()), snapshot(&a.conn()));
}

#[test]
fn a_phone_restored_from_a_copy_needs_setup_and_keeps_its_records() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    let joined = add_phone(&mut b);
    a.sync();
    b.sync();
    let before = snapshot(&b.conn());
    // A restart with this phone's own keystore blob opens the keys.
    b.slot = None;
    commands::unlock_keys(&b.db, &mut b.slot, Some(&joined.keystore_blob)).unwrap();
    assert_eq!(b.status().state, "idle");
    // A copy of the database, with a blob whose device id is another phone's: the keys open, but the state is not this phone's.
    let blob = Blob::from_text(&joined.keystore_blob).unwrap();
    let other = Blob {
        ark: blob.ark.clone(),
        token: blob.token.clone(),
        device_id: "0000000000000001".to_string(),
    }
    .to_text();
    b.slot = None;
    commands::unlock_keys(&b.db, &mut b.slot, Some(other.as_str())).unwrap();
    let restored = b.status();
    assert_eq!(restored.state, "needs-setup", "{restored:?}");
    assert_eq!(restored.reason, Some("restored-copy"));
    assert_eq!(snapshot(&b.conn()), before, "the records stay");
    // Sync is turned on again on that phone: adding it is the way back, and its first pull merges.
    add_phone(&mut b);
    b.sync();
    assert_eq!(b.status().state, "idle");
    assert_eq!(snapshot(&b.conn()), snapshot(&a.conn()));
}

/// A second space the phone holds is synced by no run: a run reads and writes the ledger space's state alone, so the other
/// space's saved state and OpenJot's tables stay as they were (ADR 0010, decision 8: a summary space has no mapper yet).
#[test]
fn a_second_space_is_left_alone_by_a_run() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    a.sync();
    let ledger = a.slot.as_ref().unwrap().ledger_space.clone();
    let mut random = OsRandom;
    let mut env = Env {
        now_ms: 0,
        random: &mut random,
    };
    let other = setup::turn_on("acct_summary", PASSWORD, &mut env).unwrap();
    let other_id = other.state.space_id.clone();
    let other_json = serde_json::to_string(&other.state).unwrap();
    a.conn()
        .execute(
            "INSERT INTO sync_spaces (space_id, kind, engine_json) VALUES (?1, 'summary', ?2)",
            params![other_id, other_json],
        )
        .unwrap();
    a.slot.as_mut().unwrap().spaces.insert(
        other_id.clone(),
        SyncedSpace {
            state: other.state,
            keyring: other.keyring,
        },
    );
    assert_eq!(
        a.slot.as_ref().unwrap().spaces_to_sync(),
        vec![ledger.clone()]
    );
    let before = snapshot(&a.conn());
    a.sync();
    assert_eq!(a.status().state, "idle", "{:?}", a.status());
    assert_eq!(
        snapshot(&a.conn()),
        before,
        "OpenJot's tables stay as they were"
    );
    let saved: String = a
        .conn()
        .query_row(
            "SELECT engine_json FROM sync_spaces WHERE space_id = ?1",
            params![other_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        saved, other_json,
        "the run saves no state for the other space"
    );
    assert_eq!(a.slot.as_ref().unwrap().ledger_space, ledger);
}

#[test]
fn nothing_readable_reaches_the_relay() {
    let (relay, _a, _b) = two_phones();
    let stored = relay.lock().unwrap().stored_bytes();
    assert!(!stored.is_empty(), "the relay stored the records");
    for secret in [MEMO, AMOUNT] {
        assert!(
            !contains(&stored, secret),
            "{secret:?} is readable on the relay"
        );
    }
}

#[test]
fn a_short_password_and_a_second_turn_on_are_refused_with_fixed_codes() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let short = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        "eleven char",
    ))
    .unwrap_err();
    assert_eq!(short, "password-weak");
    turn_on(&mut a);
    let again = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(again, "sync-already-on");
    let mut b = Phone::new(&relay, ACCOUNT);
    let refused = block_on(commands::turn_on(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(refused, "account-has-sync");
}

#[test]
fn a_twelve_character_weak_password_is_refused_before_anything_reaches_the_relay() {
    // "passwordpassword" has 16 code points, so its length passes, and zxcvbn scores it below 4.
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let weak = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        "passwordpassword",
    ))
    .unwrap_err();
    assert_eq!(weak, "password-weak");
    assert!(a.slot.is_none(), "no keys were opened");
    assert!(
        store::load(&a.conn()).unwrap().is_none(),
        "no row was saved"
    );
    let stored = relay.lock().unwrap();
    assert!(stored.bundle().is_null(), "a key bundle reached the relay");
    assert!(stored.space_id().is_none(), "a space reached the relay");
}

#[test]
fn adding_a_phone_needs_the_password_or_the_recovery_key() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    turn_on(&mut a);
    let mut b = Phone::new(&relay, ACCOUNT);
    let missing = block_on(commands::add_phone(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        None,
        None,
    ))
    .unwrap_err();
    assert_eq!(missing, "secret-missing");
}

/// The generation a restored copy of the relay answers under in the tests.
const RESTORED_GENERATION: &str = "0123456789abcdef0123456789abcdef";

/// The ledger space's engine state a phone keeps, as its saved JSON.
fn engine_json(phone: &Phone) -> String {
    phone
        .conn()
        .query_row(
            "SELECT engine_json FROM sync_spaces
             WHERE space_id = (SELECT ledger_space FROM sync_engine WHERE id = 1)",
            [],
            |row| row.get(0),
        )
        .unwrap()
}

/// The dirty records of a phone's engine, as the state keeps them.
fn dirty_keys(phone: &Phone) -> String {
    let state: serde_json::Value = serde_json::from_str(&engine_json(phone)).unwrap();
    state["dirty"].to_string()
}

/// The device id of a phone's sync clock.
fn clock_device(phone: &Phone) -> String {
    phone
        .conn()
        .query_row("SELECT device_id FROM sync_clock WHERE id = 1", [], |row| {
            row.get(0)
        })
        .unwrap()
}

#[test]
fn a_push_left_in_flight_by_a_killed_app_is_settled_by_the_next_run() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    let joined = add_phone(&mut b);
    a.sync();
    b.sync();
    b.conn()
        .execute(
            "UPDATE tags SET name = 'Trip killed' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    // The app is killed while the batch is on its way: the batch is saved as in flight, and no reply is saved.
    *b.port.kill_on_push.lock().unwrap() = true;
    let killed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| b.sync()));
    assert!(killed.is_err(), "the app died during the push");
    let saved: serde_json::Value = serde_json::from_str(&engine_json(&b)).unwrap();
    assert!(
        saved["inFlight"]
            .as_array()
            .is_some_and(|batch| !batch.is_empty()),
        "the batch is saved as in flight: {}",
        saved["inFlight"]
    );
    // The app starts again: its keys open from the keystore blob, and the next run settles the batch.
    b.slot = None;
    commands::unlock_keys(&b.db, &mut b.slot, Some(&joined.keystore_blob)).unwrap();
    b.sync();
    let status = b.status();
    assert_eq!(status.state, "idle", "{status:?}");
    assert_eq!(
        dirty_records(&b),
        0,
        "the batch's records were pushed: {}",
        dirty_keys(&b)
    );
    a.sync();
    assert!(snapshot(&a.conn()).contains(&"tag|tag_test|Trip killed".to_string()));
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
}

#[test]
fn a_record_too_large_to_send_is_a_warning_and_the_others_still_push() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    // A memo longer than one change may be: that record cannot be sent, and the tag next to it still goes.
    let memo = "m".repeat(70 * 1024);
    a.conn()
        .execute(
            "UPDATE records SET note = ?1 WHERE id = 'rec_spend'",
            [&memo],
        )
        .unwrap();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Trip big' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    a.sync();
    let status = a.status();
    assert_eq!(status.state, "idle", "{status:?}");
    assert_eq!(status.problem, None, "{status:?}");
    assert_eq!(status.warnings, vec!["too-large".to_string()], "{status:?}");
    assert_eq!(
        dirty_records(&a),
        1,
        "the record too large to send stays dirty"
    );
    b.sync();
    assert!(snapshot(&b.conn()).contains(&"tag|tag_test|Trip big".to_string()));
    // The next run raises the same warning, and does not stick.
    a.sync();
    let again = a.status();
    assert_eq!(again.state, "idle", "{again:?}");
    assert_eq!(again.warnings, vec!["too-large".to_string()], "{again:?}");
}

#[test]
fn a_restored_relay_is_followed_and_the_next_push_is_accepted() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    // The relay is backed up, then edited, and then restored from the backup: the copy answers under a new generation.
    let backup = relay.lock().unwrap().clone();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Trip after backup' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    a.sync();
    *relay.lock().unwrap() = backup.restored_as(RESTORED_GENERATION);
    // A's next edit goes out under the new generation: A follows the copy, pulls from seq 0 and pushes what the copy lacks.
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Trip A restored' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    a.sync();
    let status = a.status();
    assert_eq!(status.state, "idle", "{status:?}");
    assert_eq!(
        dirty_records(&a),
        0,
        "nothing is left unpushed: {}",
        dirty_keys(&a)
    );
    b.sync();
    assert_eq!(b.status().state, "idle", "{:?}", b.status());
    a.sync();
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
    let both = snapshot(&b.conn());
    assert!(
        both.contains(&"tag|tag_test|Trip A restored".to_string()),
        "{both:?}"
    );
    assert!(
        both.contains(&"record|rec_spend|a memo the relay must not read|98765".to_string()),
        "nothing is lost: {both:?}"
    );
}

#[test]
fn a_deny_keeps_an_edit_made_since_the_last_run() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    let fifty_tags: String = (0..50)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h{i:02}', 'Holiday {i}', '#777777', 0, 0);\n")
        })
        .collect();
    a.conn().execute_batch(BOOKS).unwrap();
    a.conn().execute_batch(&fifty_tags).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Renamed ' || id WHERE id LIKE 'tag_h%'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    assert_eq!(b.status().state, "held", "{:?}", b.status());
    // The person edits one held tag on B after the hold, and then denies the hold.
    b.conn()
        .execute("UPDATE tags SET name = 'Mine' WHERE id = 'tag_h00'", [])
        .unwrap();
    let session = b.slot.as_mut().expect("B has its keys open");
    let decided = block_on(commands::run_decide(&b.db, None, session, &b.port, false));
    assert!(!decided.lost);
    a.sync();
    b.sync();
    a.sync();
    assert!(
        snapshot(&a.conn()).contains(&"tag|tag_h00|Mine".to_string()),
        "A has the edit"
    );
    assert!(
        snapshot(&b.conn()).contains(&"tag|tag_h00|Mine".to_string()),
        "B keeps the edit"
    );
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
}

#[test]
fn an_edit_after_a_far_clock_was_taken_wins_over_it() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    // A's clock runs 20 hours ahead of the time, so its edits carry clocks B takes. B's clock must move past them.
    a.conn()
        .execute("UPDATE sync_clock SET ms = ms + 72000000", [])
        .unwrap();
    add_phone(&mut b);
    a.sync();
    b.sync();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Trip far A' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    assert!(snapshot(&b.conn()).contains(&"tag|tag_test|Trip far A".to_string()));
    b.conn()
        .execute(
            "UPDATE tags SET name = 'Trip B later' WHERE id = 'tag_test'",
            [],
        )
        .unwrap();
    b.sync();
    a.sync();
    b.sync();
    let on_a = snapshot(&a.conn());
    assert!(
        on_a.contains(&"tag|tag_test|Trip B later".to_string()),
        "{on_a:?}"
    );
    assert_eq!(on_a, snapshot(&b.conn()));
}

#[test]
fn two_fresh_phones_join_with_no_hold_and_nothing_dirty_from_the_seeds() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    a.sync();
    for phone in [&a, &b] {
        let status = phone.status();
        assert_eq!(status.state, "idle", "{status:?}");
        assert!(status.held.is_empty(), "{status:?}");
        assert_eq!(dirty_records(phone), 0, "the seeds are not dirty");
    }
    assert_eq!(snapshot(&a.conn()), snapshot(&b.conn()));
}

#[test]
fn a_restored_copy_gets_a_new_clock_device_id() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    let joined = add_phone(&mut b);
    a.sync();
    b.sync();
    let before = clock_device(&b);
    // A copy of the database, with a blob whose device id is another phone's.
    let blob = Blob::from_text(&joined.keystore_blob).unwrap();
    let other = Blob {
        ark: blob.ark.clone(),
        token: blob.token.clone(),
        device_id: "0000000000000001".to_string(),
    }
    .to_text();
    b.slot = None;
    commands::unlock_keys(&b.db, &mut b.slot, Some(other.as_str())).unwrap();
    assert_eq!(b.status().state, "needs-setup");
    let after = clock_device(&b);
    assert_eq!(after.len(), 16);
    assert_ne!(
        after, before,
        "the copy's clock writes under a device id of its own"
    );
}

#[test]
fn a_run_that_cannot_save_or_read_back_its_state_drops_the_session() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    let turned = turn_on(&mut a);
    let good = engine_json(&a);
    // The stored state cannot be read back, and no state can be saved: the run's commit fails, and so does the reload.
    a.conn()
        .execute("UPDATE sync_spaces SET engine_json = 'not a state'", [])
        .unwrap();
    a.conn()
        .execute_batch(
            "CREATE TRIGGER refuse_saves BEFORE UPDATE ON sync_spaces
             BEGIN SELECT RAISE(ABORT, 'refused by the test'); END;",
        )
        .unwrap();
    a.sync();
    assert!(a.slot.is_none(), "the session is dropped");
    let status = a.status();
    assert_eq!(status.state, "locked", "{status:?}");
    assert_eq!(
        status.problem.as_deref(),
        Some("store-failed"),
        "{status:?}"
    );
    // The refusal lifts and the state comes back: the keys open again from the keystore blob.
    a.conn().execute_batch("DROP TRIGGER refuse_saves").unwrap();
    a.conn()
        .execute("UPDATE sync_spaces SET engine_json = ?1", [&good])
        .unwrap();
    commands::unlock_keys(&a.db, &mut a.slot, Some(&turned.keystore_blob)).unwrap();
    a.lost = None;
    assert_eq!(a.status().state, "idle", "{:?}", a.status());
}

#[test]
fn the_replies_do_not_print_their_secrets() {
    let turned = TurnOnReply {
        recovery_key: "RECOVERY-SECRET-TEXT".to_string(),
        keystore_blob: "BLOB-SECRET-TEXT".to_string(),
    };
    let shown = format!("{turned:?}");
    assert!(
        !shown.contains("RECOVERY-SECRET-TEXT") && !shown.contains("BLOB-SECRET-TEXT"),
        "{shown}"
    );
    let added = KeystoreReply {
        keystore_blob: "BLOB-SECRET-TEXT".to_string(),
    };
    let shown = format!("{added:?}");
    assert!(!shown.contains("BLOB-SECRET-TEXT"), "{shown}");
}

/// The exchange over the real relay (`docs/sync-adapter.md`, Tests): phone A turns Sync on, phone B adds itself, A writes two
/// records, A runs then B, B edits and B runs then A, and both phones end with the same rows. It needs `RELAY_URL`
/// and `RELAY_TOKEN` set, and fails without them, against a relay the caller started with a scratch `RELAY_DATA`; it removes nothing there.
#[test]
#[ignore = "needs RELAY_URL and RELAY_TOKEN: a relay the caller started (docs/sync-adapter.md, Tests)"]
fn the_exchange_over_the_http_relay_converges() {
    let (Ok(url), Ok(token)) = (std::env::var("RELAY_URL"), std::env::var("RELAY_TOKEN")) else {
        // Fail, never return: a run without a relay must not pass with nothing checked.
        panic!(
            "RELAY_URL and RELAY_TOKEN must name a relay the caller started (docs/sync-adapter.md, Tests)"
        );
    };
    let origin = origin_of(&url).expect("RELAY_URL is an origin the adapter accepts");
    let relay_a = HttpRelay::new(&origin, Some(&token)).expect("an HTTP client");
    let relay_b = HttpRelay::new(&origin, Some(&token)).expect("an HTTP client");
    let db_a = Mutex::new(init_db(Path::new(":memory:")).expect("an in-memory database"));
    let db_b = Mutex::new(init_db(Path::new(":memory:")).expect("an in-memory database"));
    let mut slot_a: Option<Session> = None;
    let mut slot_b: Option<Session> = None;
    db_a.lock().unwrap().execute_batch(BOOKS).unwrap();
    block_on(commands::turn_on(
        &db_a,
        &mut slot_a,
        &relay_a,
        &origin,
        Some(&token),
        PASSWORD,
    ))
    .expect("A turns Sync on");
    block_on(commands::add_phone(
        &db_b,
        &mut slot_b,
        &relay_b,
        &origin,
        Some(&token),
        Some(PASSWORD),
        None,
    ))
    .expect("B joins the account");
    let run = |db: &Mutex<Connection>, slot: &mut Option<Session>, relay: &HttpRelay| {
        let session = slot.as_mut().expect("the phone has its keys open");
        let outcome = block_on(commands::run_sync(db, None, session, relay));
        assert!(!outcome.lost, "the run kept its state");
    };
    run(&db_a, &mut slot_a, &relay_a);
    run(&db_b, &mut slot_b, &relay_b);
    assert_eq!(
        snapshot(&db_b.lock().unwrap()),
        snapshot(&db_a.lock().unwrap())
    );
    db_b.lock()
        .unwrap()
        .execute(
            "UPDATE records SET note = 'lunch on B' WHERE id = 'rec_spend'",
            [],
        )
        .unwrap();
    run(&db_b, &mut slot_b, &relay_b);
    run(&db_a, &mut slot_a, &relay_a);
    assert_eq!(
        snapshot(&db_a.lock().unwrap()),
        snapshot(&db_b.lock().unwrap())
    );
    assert!(
        snapshot(&db_a.lock().unwrap())
            .iter()
            .any(|row| row.starts_with("record|rec_spend|lunch on B|")),
        "B's edit reached A"
    );
}

/// The key bundle a phone keeps, as the relay serves it.
fn stored_bundle(phone: &Phone) -> Value {
    let row = store::load(&phone.conn())
        .unwrap()
        .expect("the phone keeps its row");
    serde_json::from_str(&row.bundle_json.expect("a bundle is kept")).unwrap()
}

/// Whether a phone holds another device's `sync.device` record, which its comparison reached.
fn holds_another_device(phone: &Phone) -> bool {
    let session = phone.slot.as_ref().expect("the phone has its keys open");
    let state = &session.ledger().expect("the ledger space is open").state;
    state.records.iter().any(|record| {
        record.record_type == "sync.device"
            && Some(record.id.as_str()) != state.device_id.as_deref()
    })
}

#[test]
fn add_phone_is_refused_keys_held_and_the_relay_gets_no_other_call() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    turn_on(&mut a);
    // The relay was restored from a backup that lost the account's keys, so it holds them back.
    let mut b = Phone::new(&relay, ACCOUNT);
    *b.port.holding.lock().unwrap() = true;
    let refused = block_on(commands::add_phone(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        Some(PASSWORD),
        None,
    ))
    .unwrap_err();
    assert_eq!(refused, "keys-held");
    assert_eq!(
        *b.port.calls.lock().unwrap(),
        vec!["me"],
        "the account read is the only call the refusal allows"
    );
}

#[test]
fn turn_on_is_refused_keys_held_while_the_relay_holds_the_keys_back() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    turn_on(&mut a);
    let mut b = Phone::new(&relay, ACCOUNT);
    *b.port.holding.lock().unwrap() = true;
    let refused = block_on(commands::turn_on(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(refused, "keys-held");
    assert_eq!(*b.port.calls.lock().unwrap(), vec!["me"]);
}

#[test]
fn a_run_puts_back_the_keys_a_restored_relay_holds_back_and_then_syncs() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    a.sync();
    let stored = stored_bundle(&a);
    // The relay was restored from a backup that lost the bundle, so it holds the account's keys back.
    *a.port.holding.lock().unwrap() = true;
    a.conn()
        .execute(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_after', 'After', '#777777', 0, 0)",
            [],
        )
        .unwrap();
    let changes_before = relay.lock().unwrap().change_count();
    a.port.calls.lock().unwrap().clear();
    a.sync();
    let calls = a.port.calls.lock().unwrap().clone();
    assert_eq!(calls.first(), Some(&"me"), "{calls:?}");
    assert_eq!(
        calls.get(1),
        Some(&"put_keys"),
        "the stored bundle goes back before the sync: {calls:?}"
    );
    assert_eq!(
        relay.lock().unwrap().bundle(),
        stored,
        "the relay holds the phone's bundle again"
    );
    assert!(
        relay.lock().unwrap().change_count() > changes_before,
        "and the run went on to push"
    );
    assert_eq!(a.status().problem, None, "{:?}", a.status());
}

#[test]
fn a_stale_version_on_the_put_back_still_syncs() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    a.sync();
    // Another device already put a bundle at least as new, so the relay refuses this phone's bundle as stale.
    *a.port.holding.lock().unwrap() = true;
    *a.port.put_failure.lock().unwrap() = Some(Failure::Refused("stale-version"));
    a.conn()
        .execute(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_stale', 'Stale', '#777777', 0, 0)",
            [],
        )
        .unwrap();
    let changes_before = relay.lock().unwrap().change_count();
    a.sync();
    assert_eq!(a.status().problem, None, "{:?}", a.status());
    assert!(
        relay.lock().unwrap().change_count() > changes_before,
        "the run went on to push after the refusal"
    );
}

#[test]
fn a_put_back_the_relay_fails_stops_the_run_with_its_code() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    turn_on(&mut a);
    a.sync();
    *a.port.holding.lock().unwrap() = true;
    *a.port.put_failure.lock().unwrap() = Some(Failure::Unreachable);
    a.conn()
        .execute(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_down', 'Down', '#777777', 0, 0)",
            [],
        )
        .unwrap();
    let changes_before = relay.lock().unwrap().change_count();
    a.port.calls.lock().unwrap().clear();
    a.sync();
    let status = a.status();
    assert_eq!(status.state, "problem", "{status:?}");
    assert_eq!(status.problem.as_deref(), Some("relay-unreachable"));
    assert!(
        !a.port.calls.lock().unwrap().contains(&"push"),
        "the run stopped before it pushed"
    );
    assert_eq!(relay.lock().unwrap().change_count(), changes_before);
}

#[test]
fn a_partial_turn_on_resumes_with_the_same_password_and_a_phone_added_with_the_new_key_syncs() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    a.conn().execute_batch(BOOKS).unwrap();
    // The keys reach the relay and the space does not: the first turn-on's space POST fails.
    *a.port.create_space_failure.lock().unwrap() = Some(Failure::Unreachable);
    let failed = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(failed, "relay-unreachable");
    assert!(
        a.slot.is_none(),
        "nothing is saved for a turn-on the relay did not finish"
    );
    assert_eq!(relay.lock().unwrap().bundle()["version"], json!(1));
    assert!(relay.lock().unwrap().space_id().is_none());
    // The second turn-on finds keys and no space, and resumes with the same password.
    let resumed = turn_on(&mut a);
    assert_eq!(
        relay.lock().unwrap().bundle()["version"],
        json!(2),
        "one version newer"
    );
    assert!(
        relay.lock().unwrap().space_id().is_some(),
        "and the space is made"
    );
    assert_eq!(a.status().state, "idle", "{:?}", a.status());
    // The recovery key it shows is a new one, and it opens the relay's bundle.
    let bundle_json = relay.lock().unwrap().bundle().to_string();
    crate::sync::engine::setup::unlock_with_recovery(&bundle_json, &resumed.recovery_key, ACCOUNT)
        .expect("the new recovery key opens the bundle the relay holds");
    // A phone added with that recovery key takes A's records through the relay.
    // The id is one the snapshot reads (`tag_h%`), so B's copy of it is compared too.
    a.conn()
        .execute(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h_resumed', 'Resumed', '#444444', 0, 0)",
            [],
        )
        .unwrap();
    a.sync();
    let mut b = Phone::new(&relay, ACCOUNT);
    block_on(commands::add_phone(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        None,
        Some(resumed.recovery_key.as_str()),
    ))
    .expect("B joins with the new recovery key");
    b.sync();
    assert!(
        snapshot(&b.conn()).contains(&"tag|tag_h_resumed|Resumed".to_string()),
        "A: {:?} B: {:?} relay change count {}",
        a.status(),
        b.status(),
        relay.lock().unwrap().change_count(),
    );
    assert_eq!(snapshot(&b.conn()), snapshot(&a.conn()));
}

/// Another phone's bundle takes the relay's place between this turn-on's PUT and its create. The relay refuses only a reused
/// space id, and its `me.spaces` can lag a create, so the turn-on reads the account back: a bundle that is not the one it
/// put means another phone set the account up first, and this one saves nothing.
#[test]
fn a_turn_on_that_finds_another_bundle_after_its_create_saves_nothing() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    *a.port.replace_bundle_on_create.lock().unwrap() =
        Some(json!({"version": 1, "from": "another phone"}));
    let refused = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ));
    assert_eq!(refused.err(), Some("account-has-sync"));
    assert!(a.slot.is_none(), "the phone keeps no session");
    assert!(
        store::load(&a.conn()).unwrap().is_none(),
        "the phone saves no sync_engine row"
    );
}

/// A read-back that cannot reach the relay proves nothing, and the keys and the space are already there: the turn-on goes on,
/// saves its row and gives the recovery key, so the person is never left with a set-up account whose key they never saw.
#[test]
fn a_turn_on_whose_read_back_fails_still_saves_and_gives_the_recovery_key() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    *a.port.me_failure_after_create.lock().unwrap() = Some(Failure::Unreachable);
    let reply = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .expect("the turn-on succeeds although its read-back failed");
    assert!(!reply.recovery_key.is_empty());
    assert!(a.slot.is_some(), "the phone keeps its session");
    assert!(
        store::load(&a.conn()).unwrap().is_some(),
        "the phone saves its sync_engine row"
    );
}

/// The resumed turn-on reads the account back the same way: the keys reached the relay and no space did, and then another
/// phone's bundle takes the relay's place before the resume's create.
#[test]
fn a_resumed_turn_on_that_finds_another_bundle_after_its_create_saves_nothing() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    *a.port.create_space_failure.lock().unwrap() = Some(Failure::Unreachable);
    block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    *a.port.replace_bundle_on_create.lock().unwrap() =
        Some(json!({"version": 3, "from": "another phone"}));
    let refused = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ));
    assert_eq!(refused.err(), Some("account-has-sync"));
    assert!(a.slot.is_none(), "the phone keeps no session");
    assert!(
        store::load(&a.conn()).unwrap().is_none(),
        "the phone saves no sync_engine row"
    );
}

#[test]
fn a_resume_with_the_wrong_password_is_refused_and_leaves_the_relay_unchanged() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    *a.port.create_space_failure.lock().unwrap() = Some(Failure::Unreachable);
    block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    a.port.calls.lock().unwrap().clear();
    let refused = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        "a different password",
    ))
    .unwrap_err();
    assert_eq!(refused, "password-wrong");
    assert_eq!(
        *a.port.calls.lock().unwrap(),
        vec!["me"],
        "a password that does not open the bundle writes nothing"
    );
    assert_eq!(relay.lock().unwrap().bundle()["version"], json!(1));
    assert!(relay.lock().unwrap().space_id().is_none());
}

#[test]
fn keys_and_a_space_refuse_a_turn_on_and_a_resume_another_device_moved_is_account_has_sync() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    turn_on(&mut a);
    let mut b = Phone::new(&relay, ACCOUNT);
    let refused = block_on(commands::turn_on(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(refused, "account-has-sync", "keys and a space");
    // A partial turn-on whose bundle another device moved before this phone's resume put its own.
    let partial = shared_relay();
    let mut c = Phone::new(&partial, ACCOUNT);
    *c.port.create_space_failure.lock().unwrap() = Some(Failure::Unreachable);
    block_on(commands::turn_on(
        &c.db,
        &mut c.slot,
        &c.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    *c.port.put_failure.lock().unwrap() = Some(Failure::Refused("stale-version"));
    let moved = block_on(commands::turn_on(
        &c.db,
        &mut c.slot,
        &c.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(moved, "account-has-sync", "a stale bundle on the resume");
}

#[test]
fn a_held_batch_counts_its_deletes() {
    let relay = shared_relay();
    let mut a = Phone::new(&relay, ACCOUNT);
    let mut b = Phone::new(&relay, ACCOUNT);
    let fifty_tags: String = (0..50)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h{i:02}', 'Holiday {i}', '#777777', 0, 0);\n")
        })
        .collect();
    a.conn().execute_batch(BOOKS).unwrap();
    a.conn().execute_batch(&fifty_tags).unwrap();
    turn_on(&mut a);
    add_phone(&mut b);
    a.sync();
    b.sync();
    // Thirty of the fifty are deleted and twenty renamed: all fifty changes come from one author.
    a.conn()
        .execute(
            "DELETE FROM tags WHERE id IN (SELECT id FROM tags WHERE id LIKE 'tag_h%' ORDER BY id LIMIT 30)",
            [],
        )
        .unwrap();
    a.conn()
        .execute(
            "UPDATE tags SET name = 'Renamed ' || id WHERE id LIKE 'tag_h%'",
            [],
        )
        .unwrap();
    a.sync();
    b.sync();
    let held = b.status();
    assert_eq!(held.state, "held", "{held:?}");
    assert_eq!(
        held.held,
        vec![HeldBy {
            author: ACCOUNT.to_string(),
            count: 50,
            deleted: 30,
        }]
    );
}

#[test]
fn a_run_reports_the_records_it_wrote_and_a_status_reports_none() {
    let (_relay, mut a, mut b) = two_phones();
    a.conn()
        .execute_batch(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_n1', 'New 1', '#111111', 0, 0);
             INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_n2', 'New 2', '#111111', 0, 0);
             INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_n3', 'New 3', '#111111', 0, 0);",
        )
        .unwrap();
    a.sync();
    let pulled = b.sync();
    assert_eq!(
        pulled.applied, 3,
        "the three tags B wrote; A's device record is the engine's and is not counted"
    );
    assert_eq!(
        b.status().applied,
        0,
        "a status that runs nothing reports no records written"
    );
}

#[test]
fn two_phones_that_compare_devices_leave_no_review_flag() {
    let (_relay, mut a, mut b) = two_phones();
    b.conn()
        .execute(
            "INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_from_b', 'From B', '#111111', 0, 0)",
            [],
        )
        .unwrap();
    b.sync();
    a.sync();
    a.sync();
    b.sync();
    assert!(holds_another_device(&a), "A holds B's device record");
    assert!(holds_another_device(&b), "B holds A's device record");
    for phone in [&a, &b] {
        let flagged: i64 = phone
            .conn()
            .query_row("SELECT COUNT(*) FROM sync_review", [], |row| row.get(0))
            .unwrap();
        assert_eq!(flagged, 0, "a device record is never a review flag");
        assert_eq!(phone.status().review_flags, 0);
    }
}

#[test]
fn the_refusals_of_the_turn_on_and_add_phone_commands_give_their_fixed_codes() {
    let relay = shared_relay();
    // No keys on the relay: there is no account to add a phone to.
    let mut b = Phone::new(&relay, ACCOUNT);
    let none = block_on(commands::add_phone(
        &b.db,
        &mut b.slot,
        &b.port,
        ORIGIN,
        Some(TOKEN),
        Some(PASSWORD),
        None,
    ))
    .unwrap_err();
    assert_eq!(none, "no-sync-account");
    // A phone that has Sync refuses a second turn-on before it calls the relay.
    let mut a = Phone::new(&relay, ACCOUNT);
    turn_on(&mut a);
    a.port.calls.lock().unwrap().clear();
    let again = block_on(commands::turn_on(
        &a.db,
        &mut a.slot,
        &a.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    assert_eq!(again, "sync-already-on");
    assert!(a.port.calls.lock().unwrap().is_empty());
    // Keys reached the relay without a space: a phone that joins has no space to join.
    let partial = shared_relay();
    let mut c = Phone::new(&partial, ACCOUNT);
    *c.port.create_space_failure.lock().unwrap() = Some(Failure::Unreachable);
    block_on(commands::turn_on(
        &c.db,
        &mut c.slot,
        &c.port,
        ORIGIN,
        Some(TOKEN),
        PASSWORD,
    ))
    .unwrap_err();
    let mut d = Phone::new(&partial, ACCOUNT);
    let missing = block_on(commands::add_phone(
        &d.db,
        &mut d.slot,
        &d.port,
        ORIGIN,
        Some(TOKEN),
        Some(PASSWORD),
        None,
    ))
    .unwrap_err();
    assert_eq!(missing, "space-missing");
}
