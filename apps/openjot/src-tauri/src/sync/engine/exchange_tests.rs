//! The push side end to end (cfg test). Devices write, sync and push through the in-memory relay of
//! `test_relay.rs`, the way the adapter drives the engine: each request the engine makes goes to the relay, and the
//! relay's answer goes back as the input the adapter would send. Every batch is checked with the wire rules, and a
//! failing run names its seed.

use serde_json::{Value, json};

use super::keyring::Keyring;
use super::push::prepare;
use super::setup;
use super::state::{EngineState, EngineStateWire, RecordWire};
use super::test_relay::{Refusal, TestRelay};
use super::{Env, Input, Output, Request, VerdictKind, step};
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bytes::{Random, from_hex, to_hex};
use crate::sync::core::clock::{ParsedClock, format_clock};
use crate::sync::core::deletion::sign_deletion_notice;
use crate::sync::core::errors::SyncError;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{EncryptedRecord, RecordInput, encrypt_record};
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::recovery_key::encode_recovery_key;
use crate::sync::core::wire_limits::WIRE_LIMITS;
use crate::sync::core::wire_push::validate_push;

const ACCOUNT: &str = "acct-tests-1";
const PASSWORD: &str = "a long test password";
/// The device clock, in milliseconds. The records the tests write are stamped a second before it.
const NOW_MS: u64 = 1_800_000_000_000;
const SEED: u64 = 0x5EED_2026;
/// A bound on the pages and batches one sync or push may take, so a loop that never settles fails the test.
const MAX_ROUNDS: usize = 1_000;

/// A seeded random source (SplitMix64). The same seed gives the same run, so a failing run can be replayed.
pub(super) struct SeededRandom(u64);

impl SeededRandom {
    pub(super) fn new(seed: u64) -> Self {
        Self(seed)
    }

    /// The next 64 bits of the stream.
    pub(super) fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// A number below `bound`.
    pub(super) fn below(&mut self, bound: u64) -> u64 {
        self.next_u64() % bound
    }
}

impl Random for SeededRandom {
    fn bytes(&mut self, n: usize) -> Vec<u8> {
        let mut out = Vec::with_capacity(n + 8);
        while out.len() < n {
            out.extend_from_slice(&self.next_u64().to_le_bytes());
        }
        out.truncate(n);
        out
    }
}

/// A device as the adapter drives it: its state and keys, and the clock and random source the engine reads.
pub(super) struct Device {
    pub(super) state: EngineState,
    pub(super) keys: Keyring,
    random: SeededRandom,
}

/// What a run of pushes or a round did: the size and ciphertext bytes of each batch sent, and every output.
#[derive(Default)]
pub(super) struct PushRun {
    sizes: Vec<usize>,
    bytes: Vec<usize>,
    outputs: Vec<Output>,
}

impl Device {
    fn new(state: EngineState, keys: Keyring, seed: u64) -> Self {
        Self {
            state,
            keys,
            random: SeededRandom::new(seed),
        }
    }

    /// Runs one input and returns its outputs.
    fn run(&mut self, input: Input) -> Vec<Output> {
        let mut env = Env {
            now_ms: NOW_MS,
            random: &mut self.random,
        };
        step(&mut self.state, &mut self.keys, input, &mut env)
    }

    /// Pulls the pages the engine asks for, one at a time, until it asks for no more. Returns every output.
    fn pull_pages(&mut self, relay: &TestRelay, first: Vec<Output>) -> Vec<Output> {
        let mut all = Vec::new();
        let mut pending = first;
        for _ in 0..MAX_ROUNDS {
            let cursor = requested_pull(&pending);
            all.append(&mut pending);
            let Some(cursor) = cursor else {
                return all;
            };
            pending = self.run(Input::Pull {
                response: relay.pull(cursor, WIRE_LIMITS.pull_page),
            });
        }
        panic!("the engine still asked for a page after {MAX_ROUNDS} pages");
    }

    /// The adapter's sync: a pull from the device's cursor, then every page the engine asks for.
    fn sync(&mut self, relay: &TestRelay) -> Vec<Output> {
        let first = self.run(Input::SyncNow);
        self.pull_pages(relay, first)
    }

    /// Sends every batch the device has to send, as the adapter does: `prepare-push`, the relay's answer, then
    /// `push-accepted`, or `push-stale` followed by the pull the engine asks for. It stops when a prepare has no
    /// batch left to send.
    fn push_all(&mut self, relay: &mut TestRelay) -> PushRun {
        let mut run = PushRun::default();
        for _ in 0..MAX_ROUNDS {
            let outputs = self.run(Input::PreparePush);
            let body = push_body(&outputs);
            run.outputs.extend(outputs);
            let Some(body) = body else {
                return run;
            };
            run.sizes.push(batch_size(&body));
            run.bytes.push(batch_bytes(&body));
            match relay.push(ACCOUNT, &body) {
                Ok(seqs) => {
                    let answered = self.run(Input::PushAccepted { seqs });
                    run.outputs.extend(answered);
                }
                Err(Refusal::Stale(stale)) => {
                    let answered = self.run(Input::PushStale { stale });
                    let pulled = self.pull_pages(relay, answered);
                    run.outputs.extend(pulled);
                }
                Err(Refusal::Malformed(rule)) => {
                    panic!("the engine built a push the relay refuses: {rule}");
                }
            }
        }
        panic!("the device still had a batch to send after {MAX_ROUNDS} batches");
    }

    /// One full round: a sync, then every batch the device has to send.
    fn round(&mut self, relay: &mut TestRelay) -> PushRun {
        let pulled = self.sync(relay);
        let pushed = self.push_all(relay);
        PushRun {
            sizes: pushed.sizes,
            bytes: pushed.bytes,
            outputs: pulled.into_iter().chain(pushed.outputs).collect(),
        }
    }
}

/// The cursor of the pull the outputs ask for, if they ask for one.
fn requested_pull(outputs: &[Output]) -> Option<i64> {
    outputs.iter().find_map(|output| match output {
        Output::Request {
            request: Request::Pull { cursor },
        } => Some(*cursor),
        _ => None,
    })
}

/// The body of the push request the outputs carry, if they carry one.
fn push_body(outputs: &[Output]) -> Option<Value> {
    outputs.iter().find_map(|output| match output {
        Output::Request {
            request: Request::Push { body },
        } => Some(body.clone()),
        _ => None,
    })
}

/// How many changes a push body carries.
fn batch_size(body: &Value) -> usize {
    body["changes"].as_array().map_or(0, Vec::len)
}

/// How many ciphertext bytes a push body carries.
fn batch_bytes(body: &Value) -> usize {
    body["changes"].as_array().map_or(0, |changes| {
        changes
            .iter()
            .map(|change| {
                from_base64url(change["ciphertext"].as_str().unwrap_or_default())
                    .map_or(0, |bytes| bytes.len())
            })
            .sum()
    })
}

/// The verdicts the outputs carry, in order.
fn verdicts(outputs: &[Output]) -> Vec<VerdictKind> {
    outputs
        .iter()
        .filter_map(|output| match output {
            Output::Verdict { verdict, .. } => Some(*verdict),
            _ => None,
        })
        .collect()
}

/// How many verdicts of one kind the outputs carry.
fn count(outputs: &[Output], kind: VerdictKind) -> usize {
    verdicts(outputs)
        .iter()
        .filter(|verdict| **verdict == kind)
        .count()
}

/// The problem codes the outputs carry, in order.
fn problems(outputs: &[Output]) -> Vec<String> {
    outputs
        .iter()
        .filter_map(|output| match output {
            Output::Problem { code } => Some(code.clone()),
            _ => None,
        })
        .collect()
}

/// The records the outputs apply, in the order they came.
fn applied_records(outputs: &[Output]) -> Vec<RecordWire> {
    outputs
        .iter()
        .flat_map(|output| match output {
            Output::Apply { records } => records.clone(),
            _ => Vec::new(),
        })
        .collect()
}

/// The device's records, in type and id order, as the wire writes them. Two devices hold the same records when
/// their snapshots are equal.
fn snapshot(state: &EngineState) -> Vec<Value> {
    let mut records: Vec<&RecordState> = state.records.iter().collect();
    records.sort_by(|a, b| (&a.record_type, &a.id).cmp(&(&b.record_type, &b.id)));
    records
        .into_iter()
        .map(|record| serde_json::to_value(RecordWire::of(record)).expect("a record as JSON"))
        .collect()
}

/// The clock the mapper writes for a record it read at `ms`.
fn clock_at(ms: u64) -> String {
    format_clock(&ParsedClock {
        ms,
        counter: 0,
        device: "0000000000000042".to_string(),
    })
    .expect("a clock in range")
}

/// One record as the mapper hands it over: one field, stamped a second before the device's clock.
fn wire_record(record_type: &str, id: &str, field: &str, value: Value) -> RecordWire {
    serde_json::from_value(json!({
        "type": record_type,
        "id": id,
        "fields": { field: [value, clock_at(NOW_MS - 1_000)] },
    }))
    .expect("a record in the wire shape")
}

/// `count` notes, `n0000` to `n{count-1}`, each with one field set to `value`.
fn notes(count: usize, field: &str, value: &str) -> Vec<RecordWire> {
    (0..count)
        .map(|n| wire_record("note", &format!("n{n:04}"), field, json!(value)))
        .collect()
}

/// A local edit, as the person makes it.
fn edit(device: &mut Device, id: &str, field: &str, value: Value) -> Vec<Output> {
    device.run(Input::Edit {
        record_type: "note".to_string(),
        id: id.to_string(),
        field: field.to_string(),
        value,
    })
}

/// The first device: it turns Sync on, and the relay takes the space and the key bundle.
fn create_account(relay: &mut TestRelay, seed: u64) -> Device {
    let mut random = SeededRandom::new(seed);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let on = setup::turn_on(ACCOUNT, PASSWORD, &mut env).expect("turn on");
    relay
        .create_space(&on.space)
        .expect("the relay takes the space");
    relay.put_bundle(&on.bundle);
    Device::new(on.state, on.keyring, seed + 1)
}

/// A second device joins the account: it unlocks the served bundle with the password, then joins the space with
/// the relay's log and its own envelopes.
fn join_device(relay: &TestRelay, seed: u64) -> Device {
    let mut random = SeededRandom::new(seed);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let unlocked = setup::unlock_with_password(&relay.bundle().to_string(), PASSWORD, ACCOUNT)
        .expect("the password opens the bundle");
    let log: Vec<JsonValue> = relay.log().iter().map(from_serde).collect();
    let joined = setup::join(
        &unlocked,
        ACCOUNT,
        &log,
        &relay.envelopes_of(ACCOUNT),
        &mut env,
    )
    .expect("the device joins");
    Device::new(joined.state, joined.keyring, seed + 1)
}

#[test]
fn three_records_from_one_device_arrive_unchanged_on_a_device_that_joins() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(3, "title", "hello"),
    });
    assert_eq!(first.push_all(&mut relay).sizes, vec![3]);

    let mut second = join_device(&relay, SEED + 10);
    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 0);
    assert_eq!(applied_records(&pulled).len(), 3);
    assert_eq!(snapshot(&second.state), snapshot(&first.state));
    assert!(second.state.dirty.is_empty());
    assert!(second.push_all(&mut relay).sizes.is_empty());
    assert_eq!(relay.change_count(), 3);
}

#[test]
fn a_push_the_relay_has_moved_past_is_refused_then_merged_and_sent_again() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    assert_eq!(first.push_all(&mut relay).sizes, vec![20]);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);

    edit(&mut first, "n0000", "a", json!("from first"));
    assert_eq!(first.push_all(&mut relay).sizes, vec![1]);

    // The second device edits the same record without pulling first, so its push is based on a seq the relay has
    // passed. The relay refuses it as stale; the device pulls, merges and sends the merge.
    edit(&mut second, "n0000", "b", json!("from second"));
    let run = second.push_all(&mut relay);
    assert_eq!(run.sizes, vec![1, 1], "the refused batch is sent again");
    assert!(problems(&run.outputs).is_empty());

    first.sync(&relay);
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
    let merged = second
        .state
        .record("note", "n0000")
        .expect("the merged record");
    assert!(merged.fields.contains_key("a") && merged.fields.contains_key("b"));
    assert!(first.state.dirty.is_empty());
    assert!(second.state.dirty.is_empty());
}

#[test]
fn a_deletion_notice_from_the_owner_clears_the_records_and_the_unsent_edits() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(3, "title", "hello"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    edit(&mut second, "n0000", "title", json!("unsent"));

    let space = first.state.space_bytes();
    let head = from_hex(&first.state.log_state.head).expect("the head is hex");
    let seed = first
        .keys
        .signing_seed()
        .expect("the owner holds its signing seed");
    let notice = sign_deletion_notice(&space, &head, seed).expect("the owner signs the notice");
    let notice = json!({
        "space_id": notice.space_id,
        "log_head": notice.log_head,
        "signature": notice.signature,
    });
    let outputs = second.run(Input::Deletion { notice });
    assert_eq!(verdicts(&outputs), vec![VerdictKind::Applied]);
    assert!(second.state.records.is_empty());
    assert!(second.state.dirty.is_empty());
    assert!(second.push_all(&mut relay).sizes.is_empty());
}

#[test]
fn thirty_offline_edits_go_out_in_one_batch_and_arrive_unchanged_on_a_second_device() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(200, "title", "start"),
    });
    assert_eq!(first.push_all(&mut relay).sizes, vec![200]);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);

    for n in 0..30 {
        edit(
            &mut first,
            &format!("n{n:04}"),
            "title",
            json!(format!("offline {n}")),
        );
    }
    assert_eq!(first.push_all(&mut relay).sizes, vec![30]);

    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 0);
    assert_eq!(applied_records(&pulled).len(), 30);
    assert_eq!(snapshot(&second.state), snapshot(&first.state));
}

#[test]
fn a_seeded_run_of_200_operations_across_two_devices_converges() {
    let seed = SEED ^ 0xA5A5;
    println!("seeded run: seed {seed:#x}, 200 operations over two devices of one account");
    let mut relay = TestRelay::default();
    let mut ops = SeededRandom::new(seed);
    let mut first = create_account(&mut relay, seed);
    first.run(Input::LocalRecords {
        records: notes(2000, "title", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, seed + 1);
    second.sync(&relay);
    let mut devices = [first, second];

    let mut edits = 0;
    let mut refused = 0;
    let mut held = 0;
    for op in 0..200 {
        let who = ops.below(2) as usize;
        let run = match ops.below(10) {
            0..=5 => {
                let id = ops.below(2000);
                edits += 1;
                let value = format!("op {op} value {}", ops.next_u64());
                PushRun {
                    outputs: edit(
                        &mut devices[who],
                        &format!("n{id:04}"),
                        "title",
                        json!(value),
                    ),
                    ..PushRun::default()
                }
            }
            6..=7 => devices[who].round(&mut relay),
            _ => devices[who].push_all(&mut relay),
        };
        refused += count(&run.outputs, VerdictKind::Refused);
        held += count(&run.outputs, VerdictKind::Held);
    }
    for _ in 0..3 {
        for device in devices.iter_mut() {
            let run = device.round(&mut relay);
            refused += count(&run.outputs, VerdictKind::Refused);
            held += count(&run.outputs, VerdictKind::Held);
        }
    }
    println!("seeded run: seed {seed:#x}, {edits} edits, {refused} refused, {held} held");
    assert_eq!(refused, 0, "seed {seed:#x}: no change was refused");
    assert_eq!(held, 0, "seed {seed:#x}: no change was held");
    for device in &devices {
        assert!(
            device.state.dirty.is_empty(),
            "seed {seed:#x}: nothing is left to send"
        );
    }
    assert_eq!(
        snapshot(&devices[0].state),
        snapshot(&devices[1].state),
        "seed {seed:#x}: both devices hold the same records"
    );
    println!(
        "seeded run: seed {seed:#x} converged; both devices hold {} records and nothing is dirty",
        devices[0].state.records.len()
    );
}

#[test]
fn more_than_500_dirty_records_go_out_in_batches_of_500_and_a_second_device_gets_them_all() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1200, "title", "bulk"),
    });
    assert_eq!(first.push_all(&mut relay).sizes, vec![500, 500, 200]);
    assert_eq!(relay.change_count(), 1200);

    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    assert_eq!(snapshot(&second.state), snapshot(&first.state));
}

#[test]
fn batches_stay_under_the_byte_limit_when_each_record_is_large() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let big = "x".repeat(60_000);
    first.run(Input::LocalRecords {
        records: notes(100, "body", &big),
    });
    let run = first.push_all(&mut relay);
    assert!(
        run.sizes.len() >= 2,
        "100 large records need more than one batch: {:?}",
        run.sizes
    );
    assert_eq!(run.sizes.iter().sum::<usize>(), 100);
    assert!(
        run.bytes
            .iter()
            .all(|bytes| *bytes <= WIRE_LIMITS.push_bytes),
        "every batch is under {} bytes: {:?}",
        WIRE_LIMITS.push_bytes,
        run.bytes
    );
    assert_eq!(relay.change_count(), 100);
}

#[test]
fn a_record_over_the_per_change_limit_is_reported_and_left_dirty_while_the_others_go() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let mut records = notes(1, "title", "small");
    records.push(wire_record(
        "note",
        "huge",
        "body",
        json!("z".repeat(70_000)),
    ));
    first.run(Input::LocalRecords { records });
    let run = first.push_all(&mut relay);
    assert_eq!(run.sizes, vec![1]);
    assert!(problems(&run.outputs).contains(&"too-large".to_string()));
    assert_eq!(
        first.state.dirty.len(),
        1,
        "the oversized record stays dirty"
    );
}

#[test]
fn a_record_held_by_a_pull_is_not_pushed_until_the_person_decides() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);

    // Five changes to 20 held records are more than a fifth of them, so the second device holds all five.
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.push_all(&mut relay);
    edit(&mut second, "n0000", "b", json!("second"));
    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 5);
    assert_eq!(second.state.held.len(), 5);
    assert!(
        second.push_all(&mut relay).sizes.is_empty(),
        "the held record n0000 is not sent"
    );
}

#[test]
fn a_push_reply_that_does_not_match_the_batch_keeps_every_mark() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(3, "title", "hello"),
    });
    assert!(push_body(&first.run(Input::PreparePush)).is_some());
    let answered = first.run(Input::PushAccepted { seqs: vec![1, 2] });
    assert_eq!(problems(&answered), vec!["push-reply-mismatch".to_string()]);
    assert_eq!(first.state.dirty.len(), 3);
    let again = push_body(&first.run(Input::PreparePush)).expect("the batch is sent again");
    assert_eq!(batch_size(&again), 3);
}

#[test]
fn an_edit_made_while_a_batch_is_in_flight_stays_dirty_after_the_batch_is_accepted() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "title", "one"),
    });
    let body = push_body(&first.run(Input::PreparePush)).expect("a batch");
    edit(&mut first, "n0000", "title", json!("two"));
    let seqs = relay
        .push(ACCOUNT, &body)
        .expect("the relay takes the batch");
    let answered = first.run(Input::PushAccepted { seqs });
    assert!(problems(&answered).is_empty());
    assert_eq!(
        first.state.dirty.len(),
        1,
        "the edit made in flight is still to send"
    );
    let again = push_body(&first.run(Input::PreparePush)).expect("the edit is sent");
    assert_eq!(batch_size(&again), 1);
}

#[test]
fn a_settled_sync_reports_the_records_it_applied_and_asks_for_a_push_when_edits_wait() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);

    edit(&mut first, "n0000", "a", json!("first"));
    first.push_all(&mut relay);
    edit(&mut second, "n0000", "b", json!("second"));

    let pulled = second.sync(&relay);
    let applied = applied_records(&pulled);
    assert_eq!(applied.len(), 1);
    assert_eq!(applied[0].id, "n0000");
    assert!(pulled.iter().any(|output| matches!(
        output,
        Output::Request {
            request: Request::PushReady
        }
    )));
}

#[test]
fn a_tampered_encryption_fails_the_self_check_and_nothing_is_sent() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "title", "hello"),
    });
    let tamper =
        |input: &RecordInput<'_>, random: &mut dyn Random| -> Result<EncryptedRecord, SyncError> {
            let mut sealed = encrypt_record(input, random)?;
            let last = sealed.ciphertext.len() - 1;
            sealed.ciphertext[last] ^= 0x01;
            Ok(sealed)
        };
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut first.random,
    };
    let outputs = prepare(&mut first.state, &first.keys, &mut env, &tamper);
    assert_eq!(outputs, vec![Output::problem("self-check-failed")]);
    assert!(first.state.in_flight.is_empty());
    assert_eq!(first.state.dirty.len(), 1, "the record stays dirty");
}

#[test]
fn every_batch_passes_the_push_rules_and_the_relay_refuses_a_malformed_or_stale_one() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(5, "title", "hello"),
    });
    let body = push_body(&first.run(Input::PreparePush)).expect("a batch");
    assert!(
        validate_push(&from_serde(&body)).is_ok(),
        "the engine's batch passes the push rules"
    );
    assert_eq!(
        relay.push(ACCOUNT, &body).expect("the relay takes it"),
        vec![1, 2, 3, 4, 5]
    );
    assert!(matches!(
        relay.push(ACCOUNT, &json!({ "changes": [{ "blind_id": "zz" }] })),
        Err(Refusal::Malformed(_))
    ));
    assert!(matches!(
        relay.push(ACCOUNT, &body),
        Err(Refusal::Stale(ids)) if ids.len() == 5
    ));
}

#[test]
fn the_device_state_round_trips_through_json_and_holds_no_signing_seed() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(3, "title", "hello"),
    });
    first.push_all(&mut relay);
    let seed = to_hex(first.keys.signing_seed().expect("the owner holds its seed"));
    let text = serde_json::to_string(&first.state).expect("the state as JSON");
    assert!(!text.contains(&seed), "the state JSON holds no key");
    let wire: EngineStateWire = serde_json::from_str(&text).expect("the state's wire form");
    let back = EngineState::try_from(wire).expect("the state from its wire form");
    assert_eq!(back, first.state);
}

#[test]
fn the_key_bundle_opens_with_the_password_or_the_recovery_key_and_refuses_the_wrong_ones() {
    let mut random = SeededRandom::new(SEED);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let on = setup::turn_on(ACCOUNT, PASSWORD, &mut env).expect("turn on");
    let bundle = on.bundle.to_string();

    let by_password =
        setup::unlock_with_password(&bundle, PASSWORD, ACCOUNT).expect("the password opens it");
    assert_eq!(by_password.bundle_version, 1);
    assert_eq!(by_password.ark.as_slice(), on.ark.as_slice());
    let by_recovery = setup::unlock_with_recovery(&bundle, &on.recovery_key, ACCOUNT)
        .expect("the recovery key opens it");
    assert_eq!(by_recovery.ark.as_slice(), on.ark.as_slice());

    assert_eq!(
        setup::unlock_with_password(&bundle, "not the password", ACCOUNT)
            .unwrap_err()
            .code,
        "password-wrong"
    );
    assert_eq!(
        setup::unlock_with_recovery(&bundle, "not a recovery key", ACCOUNT)
            .unwrap_err()
            .code,
        "recovery-wrong"
    );
    let other_key = encode_recovery_key(&[7u8; 32]).expect("a recovery key");
    assert_eq!(
        setup::unlock_with_recovery(&bundle, &other_key, ACCOUNT)
            .unwrap_err()
            .code,
        "recovery-wrong"
    );
    let mut tampered = on.bundle.clone();
    tampered["version"] = json!(2);
    assert_eq!(
        setup::unlock_with_password(&tampered.to_string(), PASSWORD, ACCOUNT)
            .unwrap_err()
            .code,
        "keys-corrupt"
    );
}

#[test]
fn a_joining_device_opens_the_epoch_keys_that_turn_on_made() {
    let mut relay = TestRelay::default();
    let mut random = SeededRandom::new(SEED);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let on = setup::turn_on(ACCOUNT, PASSWORD, &mut env).expect("turn on");
    relay
        .create_space(&on.space)
        .expect("the relay takes the space body");
    relay.put_bundle(&on.bundle);

    let unlocked =
        setup::unlock_with_password(&on.bundle.to_string(), PASSWORD, ACCOUNT).expect("unlock");
    let log: Vec<JsonValue> = relay.log().iter().map(from_serde).collect();
    let joined = setup::join(
        &unlocked,
        ACCOUNT,
        &log,
        &relay.envelopes_of(ACCOUNT),
        &mut env,
    )
    .expect("join");
    let made = on.keyring.epoch(1).expect("turn on made epoch 1");
    let opened = joined.keyring.epoch(1).expect("join opened epoch 1");
    assert_eq!(opened.space_key.as_slice(), made.space_key.as_slice());
    assert_eq!(opened.index_key.as_slice(), made.index_key.as_slice());
    assert!(joined.state.first_pull);
    assert_eq!(joined.state.log_state.epoch, 1);
}
