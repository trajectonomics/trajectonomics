//! The headless phone's tests (`phone.rs`): phones, each a directory with its own database, over one in-memory relay
//! (`TestRelay`), run in-process through `phone::run`. No test touches the network, and each test removes its own directories.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::NaiveDate;
use rusqlite::Connection;
use serde_json::{Value, json};

use crate::db::recurring_posting_id;
use crate::sync::adapter::phone::{DATABASE, KEYSTORE, Outcome, run};
use crate::sync::adapter::relay::{Failure, LogEnvelope, LogPage, Me, RelayPort, Reply};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::test_relay::{Refusal, TestRelay};

const ORIGIN: &str = "https://relay.test";
const TOKEN: &str = "relay-token";
/// A sync password that passes the rule: 12 to 1024 code points, and a zxcvbn score of 4.
const PASSWORD: &str = "Proof-lantern-8841-zebra";
const WRONG_PASSWORD: &str = "Wrong-lantern-8841-zebra";
const ACCOUNT: &str = "acct_owner";
/// A memo the relay must never hold as text.
const MEMO: &str = "a memo the relay must not read";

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

/// The SQL that reads the test's rows, one line each, in a fixed order, so two phones can be compared (`adapter/tests.rs`).
const SNAPSHOT: &str = "
SELECT 'tag|' || id || '|' || name FROM tags WHERE id = 'tag_test' OR id LIKE 'tag_h%'
UNION ALL SELECT 'account|' || id || '|' || name_en FROM accounts WHERE id = 'bank_test'
UNION ALL SELECT 'category|' || id || '|' || name_en FROM categories WHERE id = 'cat_test'
UNION ALL SELECT 'record|' || id || '|' || COALESCE(note, '') || '|' || CAST(amount_satang AS TEXT)
  FROM records WHERE id LIKE 'rec_%'
ORDER BY 1";

/// A folder under the system's temporary directory, with one folder per phone. It is removed when the test ends, as
/// `copy.rs`'s tests name theirs.
struct Root(PathBuf);

impl Root {
    fn new() -> Self {
        Root(std::env::temp_dir().join(format!("openjot-phone-{}", uuid::Uuid::new_v4().simple())))
    }

    fn phone(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Root {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// The shared in-memory relay, the calls the phones made to it in order, and the origin and token each phone reached it with.
#[derive(Clone)]
struct Net {
    relay: Arc<Mutex<TestRelay>>,
    calls: Arc<Mutex<Vec<&'static str>>>,
    reached: Arc<Mutex<Vec<(String, Option<String>)>>>,
}

impl Net {
    fn new() -> Self {
        Net {
            relay: Arc::new(Mutex::new(TestRelay::default())),
            calls: Arc::new(Mutex::new(Vec::new())),
            reached: Arc::new(Mutex::new(Vec::new())),
        }
    }

    /// Runs one command on the phone in `dir`. Every phone reaches the one shared relay.
    fn command(&self, dir: &Path, command: &str, stdin: &str) -> Outcome {
        run(dir, command, stdin, |origin: &str, token: Option<&str>| {
            self.reached
                .lock()
                .unwrap()
                .push((origin.to_string(), token.map(str::to_string)));
            Ok(Port {
                relay: Arc::clone(&self.relay),
                calls: Arc::clone(&self.calls),
            })
        })
    }

    /// How many calls reached the relay.
    fn calls(&self) -> usize {
        self.calls.lock().unwrap().len()
    }
}

/// One phone's port onto the shared relay: the account's calls over `TestRelay`, as `adapter/tests.rs`'s `Port` makes them,
/// without its failure injection.
struct Port {
    relay: Arc<Mutex<TestRelay>>,
    calls: Arc<Mutex<Vec<&'static str>>>,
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
        let (keys, spaces) = self.with(|relay| {
            let bundle = relay.bundle();
            (
                (!bundle.is_null()).then_some(bundle),
                relay.space_id().into_iter().collect::<Vec<String>>(),
            )
        });
        Ok(Reply {
            body: Me {
                account_id: ACCOUNT.to_string(),
                keys,
                keys_held: false,
                spaces,
            },
            generation: None,
        })
    }

    async fn put_keys(&self, bundle: &Value) -> Result<Reply<()>, Failure> {
        self.note("put_keys");
        self.with(|relay| relay.put_bundle(bundle));
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn create_space(&self, body: &Value) -> Result<Reply<()>, Failure> {
        self.note("create_space");
        self.with(|relay| relay.create_space(body))
            .map_err(|_| Failure::Refused("relay-refused"))?;
        Ok(Reply {
            body: (),
            generation: self.generation_now(),
        })
    }

    async fn read_log(&self, _space: &str, after: Option<i64>) -> Result<Reply<LogPage>, Failure> {
        self.note("read_log");
        let (log, envelopes) = self.with(|relay| (relay.log(), relay.envelopes_of(ACCOUNT)));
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
        match self.with(|relay| relay.push(ACCOUNT, body)) {
            Ok(seqs) => Ok(Reply {
                body: seqs,
                generation: self.generation_now(),
            }),
            Err(Refusal::Stale(ids)) => Err(Failure::Stale(ids)),
            Err(Refusal::Malformed(_)) => Err(Failure::Refused("relay-refused")),
        }
    }
}

/// The stdin of a command: one JSON object.
fn input(value: Value) -> String {
    value.to_string()
}

/// The reply a command wrote, read as JSON. A reply is exactly one line.
fn reply(outcome: &Outcome) -> Value {
    assert_eq!(
        outcome.stdout.matches('\n').count(),
        1,
        "a reply is one line"
    );
    serde_json::from_str(outcome.stdout.trim_end()).expect("a JSON reply")
}

/// The device id a phone's `device-id` names, which is a 16-digit hex text while the phone has one.
fn device_of(net: &Net, dir: &Path) -> String {
    let outcome = net.command(dir, "device-id", "");
    assert_eq!(outcome.exit, 0, "{}", outcome.stderr);
    reply(&outcome)["deviceId"]
        .as_str()
        .expect("a device id")
        .to_string()
}

/// The first column of each row `sql` gives, as text, read from the phone's database file once its command has closed it.
fn read(dir: &Path, sql: &str) -> Vec<String> {
    let conn = Connection::open(dir.join(DATABASE)).unwrap();
    let mut statement = conn.prepare(sql).unwrap();
    statement
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn snapshot(dir: &Path) -> Vec<String> {
    read(dir, SNAPSHOT)
}

fn contains(haystack: &[u8], needle: &str) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle.as_bytes())
}

/// Nothing a command writes to stderr is a secret. Stdout names the recovery key only in `turn-on`'s reply.
fn assert_no_secret_on_stderr(outcome: &Outcome, secrets: &[&str]) {
    for secret in secrets {
        assert!(!outcome.stderr.contains(*secret), "stderr names a secret");
    }
}

/// Phone A's start: Sync turned on with the password, the books and their padding written, and one run. Gives the recovery key
/// that the turn-on returned.
fn turn_on_with_books(net: &Net, dir: &Path) -> String {
    let turned_on = net.command(
        dir,
        "turn-on",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(turned_on.exit, 0, "{}", turned_on.stderr);
    let recovery = reply(&turned_on)["recoveryKey"]
        .as_str()
        .expect("a recovery key")
        .to_string();
    let books = net.command(
        dir,
        "sql",
        &input(json!({"sql": format!("{BOOKS}{}", padding())})),
    );
    assert_eq!(books.exit, 0, "{}", books.stderr);
    assert_eq!(net.command(dir, "sync", "").exit, 0);
    recovery
}

/// A phone that joins the account with the password, and runs once.
fn join_by_password(net: &Net, dir: &Path) {
    let joined = net.command(
        dir,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_eq!(net.command(dir, "sync", "").exit, 0);
}

#[test]
fn two_phones_share_their_records_through_one_relay() {
    let root = Root::new();
    let net = Net::new();
    let (a, b) = (root.phone("a"), root.phone("b"));

    let turned_on = net.command(
        &a,
        "turn-on",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(turned_on.exit, 0, "{}", turned_on.stderr);
    let recovery = reply(&turned_on)["recoveryKey"]
        .as_str()
        .expect("a recovery key")
        .to_string();
    assert!(a.join(KEYSTORE).is_file(), "turn-on writes the keystore");
    assert!(
        !a.join("keystore.tmp").exists(),
        "the keystore's temporary file is renamed away"
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(a.join(KEYSTORE)).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600, "the keystore is private to the owner");
    }
    assert_no_secret_on_stderr(&turned_on, &[PASSWORD, TOKEN, &recovery]);
    let a_device = device_of(&net, &a);
    assert_eq!(a_device.len(), 16, "a device id is 16 hex digits");

    let books = net.command(
        &a,
        "sql",
        &input(json!({"sql": format!("{BOOKS}{}", padding())})),
    );
    assert_eq!(books.exit, 0, "{}", books.stderr);
    let synced = net.command(&a, "sync", "");
    assert_eq!(synced.exit, 0, "{}", synced.stderr);
    assert_eq!(reply(&synced)["status"]["state"], "idle");

    // B joins with the password. Its first run takes A's books as they are.
    let joined = net.command(
        &b,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_eq!(reply(&joined), json!({"ok": true}));
    assert!(b.join(KEYSTORE).is_file(), "add-phone writes the keystore");
    assert_no_secret_on_stderr(&joined, &[PASSWORD, TOKEN, &recovery]);
    let b_synced = net.command(&b, "sync", "");
    assert_eq!(b_synced.exit, 0, "{}", b_synced.stderr);
    assert_eq!(snapshot(&b), snapshot(&a), "B's rows are A's");
    assert!(
        snapshot(&b).contains(&format!("record|rec_spend|{MEMO}|98765")),
        "the spending record came over"
    );

    // B edits the memo. B's run sends the edit, and A's run brings it back.
    let edit = net.command(
        &b,
        "sql",
        &input(json!({"sql": "UPDATE records SET note = 'lunch on B' WHERE id = 'rec_spend'"})),
    );
    assert_eq!(edit.exit, 0, "{}", edit.stderr);
    assert_eq!(net.command(&b, "sync", "").exit, 0);
    assert_eq!(net.command(&a, "sync", "").exit, 0);
    assert_eq!(
        read(&a, "SELECT note FROM records WHERE id = 'rec_spend'"),
        vec!["lunch on B".to_string()]
    );
    assert_eq!(snapshot(&a), snapshot(&b));

    // The relay holds the memo only as ciphertext, and every phone reached it at the origin and with the token it was given.
    let stored = net.relay.lock().unwrap().stored_bytes();
    assert!(!contains(&stored, MEMO), "the relay holds the memo as text");
    let reached = net.reached.lock().unwrap().clone();
    assert!(
        reached
            .iter()
            .all(|(origin, token)| origin == ORIGIN && token.as_deref() == Some(TOKEN)),
        "a phone reached the relay at another origin or with another token"
    );
}

#[test]
fn a_phone_added_with_the_recovery_key_joins_and_syncs() {
    let root = Root::new();
    let net = Net::new();
    let (a, c) = (root.phone("a"), root.phone("c"));
    let recovery = turn_on_with_books(&net, &a);

    let joined = net.command(
        &c,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "recoveryKey": recovery})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_eq!(reply(&joined), json!({"ok": true}));
    assert_eq!(net.command(&c, "sync", "").exit, 0);
    assert_eq!(snapshot(&c), snapshot(&a), "C has A's rows");
    assert_no_secret_on_stderr(&joined, &[PASSWORD, TOKEN, recovery.as_str()]);
}

#[test]
fn a_wrong_password_joins_nothing_and_writes_no_keystore() {
    let root = Root::new();
    let net = Net::new();
    let (a, c) = (root.phone("a"), root.phone("c"));
    turn_on_with_books(&net, &a);

    let refused = net.command(
        &c,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": WRONG_PASSWORD})),
    );
    assert_eq!(refused.exit, 1, "{}", refused.stderr);
    assert_eq!(
        reply(&refused),
        json!({"ok": false, "error": "password-wrong"})
    );
    assert!(!c.join(KEYSTORE).exists(), "no keystore is written");
    assert_eq!(
        reply(&net.command(&c, "status", ""))["status"]["state"],
        "off"
    );
    assert_no_secret_on_stderr(&refused, &[WRONG_PASSWORD, TOKEN]);
}

#[test]
fn a_weak_password_and_a_bad_relay_url_are_refused_before_the_relay() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");

    let weak = net.command(
        &a,
        "turn-on",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": "passwordpassword"})),
    );
    assert_eq!(weak.exit, 1, "{}", weak.stderr);
    assert_eq!(reply(&weak), json!({"ok": false, "error": "password-weak"}));
    assert_no_secret_on_stderr(&weak, &["passwordpassword", TOKEN]);

    let bad_url = net.command(
        &a,
        "turn-on",
        &input(
            json!({"relayUrl": "http://relay.example.com", "token": TOKEN, "password": PASSWORD}),
        ),
    );
    assert_eq!(bad_url.exit, 1, "{}", bad_url.stderr);
    assert_eq!(
        reply(&bad_url),
        json!({"ok": false, "error": "bad-relay-url"})
    );

    assert_eq!(net.calls(), 0, "no call reached the relay");
    assert!(!a.join(KEYSTORE).exists(), "no keystore is written");
}

#[test]
fn a_copy_of_a_phone_needs_setup_and_joins_again_with_a_device_id_of_its_own() {
    let root = Root::new();
    let net = Net::new();
    let (a, b, c) = (root.phone("a"), root.phone("b"), root.phone("c"));
    turn_on_with_books(&net, &a);
    join_by_password(&net, &b);

    // C is a copy of A's database with no keystore: the file, and its write-ahead log when there is one.
    fs::create_dir_all(&c).unwrap();
    fs::copy(a.join(DATABASE), c.join(DATABASE)).unwrap();
    let wal = format!("{DATABASE}-wal");
    if a.join(&wal).exists() {
        fs::copy(a.join(&wal), c.join(&wal)).unwrap();
    }
    let a_device = device_of(&net, &a);

    let restored = net.command(&c, "status", "");
    assert_eq!(restored.exit, 0, "{}", restored.stderr);
    assert_eq!(reply(&restored)["status"]["state"], "needs-setup");
    assert_eq!(reply(&restored)["status"]["reason"], "restored-copy");
    assert_eq!(
        reply(&net.command(&c, "device-id", ""))["deviceId"],
        Value::Null,
        "a restored copy has no engine state until it is added back, so it names no device of A's"
    );

    let joined = net.command(
        &c,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_ne!(
        device_of(&net, &c),
        a_device,
        "the copy's phone has a device id of its own"
    );
    assert_eq!(net.command(&c, "sync", "").exit, 0);
    assert_eq!(snapshot(&c), snapshot(&a), "C ends with A's rows");
}

#[test]
fn a_record_is_upserted_and_deleted_and_recurring_rent_posts_once_a_day() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    let books = net.command(&a, "sql", &input(json!({"sql": BOOKS})));
    assert_eq!(books.exit, 0, "{}", books.stderr);

    let saved = net.command(
        &a,
        "upsert-record",
        &input(json!({
            "kind": "spending",
            "amountSatang": 4200,
            "localDate": "2026-03-04",
            "localTime": "09:15",
            "accountId": "bank_test",
            "categoryId": "cat_test",
            "payeeRaw": "Cafe",
            "note": "saved by the phone",
            "tagIds": []
        })),
    );
    assert_eq!(saved.exit, 0, "{}", saved.stderr);
    let id = reply(&saved)["id"]
        .as_str()
        .expect("a record id")
        .to_string();
    assert_eq!(
        read(
            &a,
            &format!(
                "SELECT note || '|' || CAST(amount_satang AS TEXT) FROM records WHERE id = '{id}'"
            )
        ),
        vec!["saved by the phone|4200".to_string()],
        "the record reads back as it was saved"
    );

    let deleted = net.command(&a, "delete-record", &input(json!({"id": id})));
    assert_eq!(deleted.exit, 0, "{}", deleted.stderr);
    assert_eq!(reply(&deleted), json!({"ok": true}));
    assert!(
        read(&a, &format!("SELECT id FROM records WHERE id = '{id}'")).is_empty(),
        "the record is gone"
    );

    // A monthly rent due on 2026-03-10. The rule is written with sql, as adapter/tests.rs writes its rent rule.
    let rule = net.command(
        &a,
        "sql",
        &input(json!({"sql": "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw, tag_ids,
            frequency, next_run_date, active, counts_as_income)
            VALUES ('rule_rent', 'spending', 500000, 'cash', 'Landlord', '[]', 'monthly', '2026-03-10', 1, 1)"})),
    );
    assert_eq!(rule.exit, 0, "{}", rule.stderr);
    let posted = net.command(&a, "post-recurring", &input(json!({"today": "2026-03-10"})));
    assert_eq!(posted.exit, 0, "{}", posted.stderr);
    assert_eq!(reply(&posted), json!({"ok": true, "posted": 1}));
    let due = NaiveDate::from_ymd_opt(2026, 3, 10).unwrap();
    let posting = recurring_posting_id("rule_rent", due);
    assert_eq!(
        read(
            &a,
            &format!("SELECT id FROM records WHERE id = '{posting}'")
        ),
        vec![posting.clone()],
        "the posting is a record"
    );
    let again = net.command(&a, "post-recurring", &input(json!({"today": "2026-03-10"})));
    assert_eq!(again.exit, 0, "{}", again.stderr);
    assert_eq!(reply(&again), json!({"ok": true, "posted": 0}));
}

/// Two phones where B holds A's batch: every one of fifty tags renamed on A, more than a fifth of what B holds, from one author.
fn held_on_b(net: &Net, root: &Root) -> (PathBuf, PathBuf) {
    let (a, b) = (root.phone("a"), root.phone("b"));
    turn_on_with_books(net, &a);
    join_by_password(net, &b);
    let fifty_tags: String = (0..50)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h{i:02}', 'Holiday {i}', '#777777', 0, 0);\n")
        })
        .collect();
    assert_eq!(
        net.command(&a, "sql", &input(json!({"sql": fifty_tags})))
            .exit,
        0
    );
    assert_eq!(net.command(&a, "sync", "").exit, 0);
    assert_eq!(net.command(&b, "sync", "").exit, 0);
    let renamed = net.command(
        &a,
        "sql",
        &input(json!({"sql": "UPDATE tags SET name = 'Renamed ' || id WHERE id LIKE 'tag_h%'"})),
    );
    assert_eq!(renamed.exit, 0, "{}", renamed.stderr);
    assert_eq!(net.command(&a, "sync", "").exit, 0);
    assert_eq!(net.command(&b, "sync", "").exit, 0);

    let held = reply(&net.command(&b, "status", ""));
    assert_eq!(held["status"]["state"], "held", "{held}");
    assert_eq!(
        held["status"]["held"],
        json!([{"author": ACCOUNT, "count": 50, "deleted": 0}])
    );
    (a, b)
}

#[test]
fn a_held_batch_waits_for_the_decision_and_a_deny_clears_it() {
    let root = Root::new();
    let net = Net::new();
    let (_a, b) = held_on_b(&net, &root);

    let denied = net.command(&b, "decide", &input(json!({"approve": false})));
    assert_eq!(denied.exit, 0, "{}", denied.stderr);
    let after = reply(&denied);
    assert_eq!(after["status"]["state"], "idle", "{after}");
    assert_eq!(after["status"]["held"], json!([]));
    assert_eq!(
        read(&b, "SELECT name FROM tags WHERE id = 'tag_h00'"),
        vec!["Holiday 0".to_string()],
        "B keeps its own version"
    );
}

#[test]
fn an_approved_held_batch_takes_the_other_phones_changes() {
    let root = Root::new();
    let net = Net::new();
    let (a, b) = held_on_b(&net, &root);

    let approved = net.command(&b, "decide", &input(json!({"approve": true})));
    assert_eq!(approved.exit, 0, "{}", approved.stderr);
    let after = reply(&approved);
    assert_eq!(after["status"]["state"], "idle", "{after}");
    assert_eq!(after["status"]["held"], json!([]));
    assert_eq!(
        read(&b, "SELECT name FROM tags WHERE id = 'tag_h00'"),
        vec!["Renamed tag_h00".to_string()],
        "B takes A's version"
    );
    assert_eq!(snapshot(&b), snapshot(&a), "the phones agree");
}

#[test]
fn a_failing_command_gives_its_fixed_code_and_never_its_text() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    let failed = net.command(
        &a,
        "sql",
        &input(json!({"sql": format!("INSERT INTO no_such_table (note) VALUES ('{MEMO}')")})),
    );
    assert_eq!(failed.exit, 1, "{}", failed.stderr);
    assert_eq!(reply(&failed), json!({"ok": false, "error": "sql-failed"}));
    assert!(
        !failed.stdout.contains(MEMO) && !failed.stderr.contains(MEMO),
        "the SQL's text stays out of the reply and the log"
    );
}

#[test]
fn turning_off_removes_the_keystore_and_keeps_the_records() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    turn_on_with_books(&net, &a);
    let before = snapshot(&a);

    let off = net.command(&a, "turn-off", "");
    assert_eq!(off.exit, 0, "{}", off.stderr);
    assert_eq!(reply(&off), json!({"ok": true}));
    assert!(!a.join(KEYSTORE).exists(), "turn-off removes the keystore");
    assert_eq!(
        reply(&net.command(&a, "status", ""))["status"]["state"],
        "off"
    );
    assert_eq!(
        reply(&net.command(&a, "device-id", ""))["deviceId"],
        Value::Null
    );
    assert_eq!(snapshot(&a), before, "the records stay");

    // With no keys open, a run runs nothing and gives the status it has.
    let synced = net.command(&a, "sync", "");
    assert_eq!(synced.exit, 0, "{}", synced.stderr);
    assert_eq!(reply(&synced)["status"]["state"], "off");
}

#[test]
fn a_bad_command_or_stdin_exits_2_with_usage_and_touches_nothing() {
    let root = Root::new();
    let net = Net::new();
    let dir = root.phone("u");
    let cases = [
        ("no-such-command", ""),
        ("sql", "not json {"),
        (
            "turn-on",
            r#"{"relayUrl":"https://relay.test","password":"Wrong-lantern-8841-zebra","token":5}"#,
        ),
        (
            "turn-on",
            r#"{"relayUrl":"https://relay.test","password":"Wrong-lantern-8841-zebra"}"#,
        ),
        ("upsert-record", r#"{"kind":"spending"}"#),
        ("post-recurring", r#"{"today":"March 10"}"#),
        ("decide", r#"{"approve":"yes"}"#),
        ("sync", "[1, 2]"),
    ];
    for (command, stdin) in cases {
        let outcome = net.command(&dir, command, stdin);
        assert_eq!(outcome.exit, 2, "{command}");
        assert_eq!(
            outcome.stdout, "{\"ok\":false,\"error\":\"usage\"}\n",
            "{command}"
        );
        assert_eq!(
            outcome.stderr.lines().count(),
            1,
            "{command}: one line of reason"
        );
        assert!(
            !outcome.stderr.contains("Wrong-lantern"),
            "{command}: stderr names the password"
        );
        assert!(
            stdin.is_empty() || !outcome.stderr.contains(stdin),
            "{command}: stderr echoes stdin"
        );
    }
    assert!(!dir.exists(), "a usage error opens no database");
    assert_eq!(net.calls(), 0, "a usage error reaches no relay");
}

#[test]
fn an_unreadable_keystore_stops_the_command_and_keeps_the_state() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    turn_on_with_books(&net, &a);
    let blob = fs::read_to_string(a.join(KEYSTORE)).unwrap();

    // A keystore that is a folder cannot be read. The phone must stop, not take the restored-copy path.
    fs::remove_file(a.join(KEYSTORE)).unwrap();
    fs::create_dir(a.join(KEYSTORE)).unwrap();
    let stuck = net.command(&a, "status", "");
    assert_eq!(stuck.exit, 1, "{}", stuck.stderr);
    assert_eq!(
        reply(&stuck),
        json!({"ok": false, "error": "keystore-unreadable"})
    );

    fs::remove_dir(a.join(KEYSTORE)).unwrap();
    fs::write(a.join(KEYSTORE), &blob).unwrap();
    assert_eq!(
        reply(&net.command(&a, "status", ""))["status"]["state"],
        "idle",
        "the state was kept"
    );
}
