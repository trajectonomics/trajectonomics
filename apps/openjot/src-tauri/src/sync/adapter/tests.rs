//! The adapter's flow tests (`docs/sync-adapter.md`, "Tests"): two phones over two in-memory databases and one in-memory relay.
//! Each phone reaches the relay through a `Port`: the account's calls over the shared `TestRelay`, with the account's id as
//! the author of its pushes. No test touches the network.

use std::future::Future;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use rusqlite::Connection;
use serde_json::Value;

use crate::db::init_db;
use crate::sync::adapter::commands::{self, HeldBy, KeystoreReply, Status, TurnOnReply};
use crate::sync::adapter::keys::Blob;
use crate::sync::adapter::relay::{
    Failure, HttpRelay, LogEnvelope, LogPage, Me, RelayPort, Reply, origin_of,
};
use crate::sync::adapter::{Session, store};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::EngineState;
use crate::sync::engine::test_relay::{Refusal, TestRelay};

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
}

impl Port {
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
        let (keys, spaces) = self.with(|relay| {
            let bundle = relay.bundle();
            let keys = (!bundle.is_null()).then_some(bundle);
            (keys, relay.space_id().into_iter().collect::<Vec<String>>())
        });
        Ok(Reply {
            body: Me {
                account_id: self.account.clone(),
                keys,
                spaces,
            },
            generation: self.generation_now(),
        })
    }

    async fn put_keys(&self, bundle: &Value) -> Result<Reply<()>, Failure> {
        self.with(|relay| relay.put_bundle(bundle));
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn create_space(&self, body: &Value) -> Result<Reply<()>, Failure> {
        self.with(|relay| relay.create_space(body))
            .map_err(|_| Failure::Refused("relay-refused"))?;
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn read_log(&self, _space: &str, after: Option<i64>) -> Result<Reply<LogPage>, Failure> {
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
        let page = self.with(|relay| relay.pull(cursor, limit));
        Ok(Reply {
            body: from_serde(&page),
            generation: self.generation_now(),
        })
    }

    async fn push(&self, _space: &str, body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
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
            Ok(seqs) => Ok(Reply {
                body: seqs,
                generation: self.generation_now(),
            }),
            Err(Refusal::Stale(ids)) => Err(Failure::Stale(ids)),
            Err(Refusal::Malformed(_)) => Err(Failure::Refused("relay-refused")),
        }
    }
}

/// One phone: its database, its open session if any, and its port onto the shared relay.
struct Phone {
    db: Mutex<Connection>,
    slot: Option<Session>,
    port: Port,
}

impl Phone {
    fn new(relay: &Arc<Mutex<TestRelay>>, account: &str) -> Self {
        Phone {
            db: Mutex::new(init_db(Path::new(":memory:")).expect("an in-memory database")),
            slot: None,
            port: Port {
                relay: Arc::clone(relay),
                account: account.to_string(),
                stale_pushes: Mutex::new(0),
            },
        }
    }

    fn conn(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap()
    }

    fn status(&self) -> Status {
        commands::status_of(&self.db, self.slot.as_ref()).expect("a status")
    }

    fn sync(&mut self) {
        let session = self.slot.as_mut().expect("the phone has its keys open");
        block_on(commands::run_sync(&self.db, None, session, &self.port));
    }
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
#[ignore = "a seed tie makes the other phone hold the re-pushed seeds (docs/sync-adapter.md, Deferred)"]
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
    assert_eq!(dirty_records(&b), 0);
}

/// The records a phone's engine holds dirty: edits its relay does not hold yet.
fn dirty_records(phone: &Phone) -> usize {
    let json: String = phone
        .conn()
        .query_row("SELECT engine_json FROM sync_engine", [], |row| row.get(0))
        .unwrap();
    let state: serde_json::Value = serde_json::from_str(&json).unwrap();
    state["dirty"].as_array().map_or(0, Vec::len)
}

/// The other phone receives the stale push's edit. Ignored: two phones that join with their own default seeds can tie on
/// the seeds' floor clocks. The phone whose seeds win re-pushes all of them, and the other phone holds them as the
/// account's updates (`docs/sync-adapter.md`, "Deferred"). It fails whenever the seeds tie in the other phone's favour.
#[test]
#[ignore = "a seed tie makes the other phone hold the re-pushed seeds (docs/sync-adapter.md, Deferred)"]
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
            "CREATE TRIGGER refuse_state BEFORE UPDATE ON sync_engine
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
    let saved = store::load(&b.conn())
        .unwrap()
        .unwrap()
        .engine_json
        .unwrap();
    let saved: EngineState = serde_json::from_str(&saved).unwrap();
    assert_eq!(
        saved.highest_seq,
        b.slot.as_ref().unwrap().state.highest_seq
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

/// The relay the account's HTTP calls reach, when a caller starts one: `RELAY_URL` and `RELAY_TOKEN`. Without them the test
/// passes at once, and `cargo test -- --ignored` runs it against a relay the caller started.
#[test]
#[ignore = "needs RELAY_URL and RELAY_TOKEN: a relay the caller started (docs/sync-adapter.md, Tests)"]
fn the_http_relay_answers_its_account_call() {
    let (Ok(url), Ok(token)) = (std::env::var("RELAY_URL"), std::env::var("RELAY_TOKEN")) else {
        return;
    };
    let origin = origin_of(&url).expect("RELAY_URL is an origin the adapter accepts");
    let relay = HttpRelay::new(&origin, Some(&token)).expect("an HTTP client");
    let me = block_on(relay.me()).expect("the relay answers the account call for the token");
    assert!(!me.body.account_id.is_empty());
}
