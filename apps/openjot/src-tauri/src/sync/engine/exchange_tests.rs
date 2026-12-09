//! The push side end to end (cfg test). Devices write, sync and push through the in-memory relay of
//! `test_relay.rs`, the way the adapter drives the engine: each request the engine makes goes to the relay, and the
//! relay's answer goes back as the input the adapter would send. Every batch is checked with the wire rules, and a
//! failing run names its seed.

use std::cmp::Ordering;
use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::keyring::Keyring;
use super::push::prepare;
use super::setup;
use super::state::{EngineState, EngineStateWire, InFlight, RecordKey, RecordWire};
use super::test_relay::{Refusal, TestRelay};
use super::{Env, Input, Output, Request, VerdictKind, step};
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::{Random, from_hex, to_hex};
use crate::sync::core::change::{ChangeFields, sign_change};
use crate::sync::core::clock::{ParsedClock, compare_clocks, format_clock};
use crate::sync::core::deletion::sign_deletion_notice;
use crate::sync::core::errors::{SyncError, SyncErrorCode};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{EncryptedRecord, RecordInput, blind_id, encrypt_record};
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::recovery_key::encode_recovery_key;
use crate::sync::core::wire_limits::WIRE_LIMITS;
use crate::sync::core::wire_push::validate_push;

pub(super) const ACCOUNT: &str = "acct-tests-1";
pub(super) const PASSWORD: &str = "a long test password";
/// The device clock, in milliseconds. The records the tests write are stamped a second before it.
pub(super) const NOW_MS: u64 = 1_800_000_000_000;
pub(super) const SEED: u64 = 0x5EED_2026;
/// A bound on the pages and batches one sync or push may take, so a loop that never settles fails the test.
pub(super) const MAX_ROUNDS: usize = 1_000;
pub(super) const DAY_MS: u64 = 24 * 60 * 60 * 1000;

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
    pub(super) random: SeededRandom,
}

/// What a run of pushes or a round did: the size and ciphertext bytes of each batch sent, every output, and how many
/// batches the relay refused as stale (`409`).
#[derive(Default)]
pub(super) struct PushRun {
    pub(super) sizes: Vec<usize>,
    pub(super) bytes: Vec<usize>,
    pub(super) outputs: Vec<Output>,
    pub(super) stale: usize,
}

impl Device {
    pub(super) fn new(state: EngineState, keys: Keyring, seed: u64) -> Self {
        Self {
            state,
            keys,
            random: SeededRandom::new(seed),
        }
    }

    /// Runs one input and returns its outputs.
    pub(super) fn run(&mut self, input: Input) -> Vec<Output> {
        let mut env = Env {
            now_ms: NOW_MS,
            random: &mut self.random,
        };
        step(&mut self.state, &mut self.keys, input, &mut env)
    }

    /// Pulls the pages the engine asks for, one at a time, until it asks for no more. Returns every output.
    pub(super) fn pull_pages(&mut self, relay: &TestRelay, first: Vec<Output>) -> Vec<Output> {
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
    pub(super) fn sync(&mut self, relay: &TestRelay) -> Vec<Output> {
        let first = self.run(Input::SyncNow);
        self.pull_pages(relay, first)
    }

    /// Delivers a push reply the relay sent this device. A stale reply is followed by the pulls the engine asks for.
    pub(super) fn answer(&mut self, relay: &TestRelay, input: Input) -> Vec<Output> {
        let answered = self.run(input);
        self.pull_pages(relay, answered)
    }

    /// Sends every batch the device has to send, as the adapter does: `prepare-push`, the relay's answer, then
    /// `push-accepted`, or `push-stale` followed by the pull the engine asks for. It stops when a prepare has no
    /// batch left to send.
    pub(super) fn push_all(&mut self, relay: &mut TestRelay) -> PushRun {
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
                    run.stale += 1;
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
}

/// The cursor of the pull the outputs ask for, if they ask for one.
pub(super) fn requested_pull(outputs: &[Output]) -> Option<i64> {
    outputs.iter().find_map(|output| match output {
        Output::Request {
            request: Request::Pull { cursor },
        } => Some(*cursor),
        _ => None,
    })
}

/// The body of the push request the outputs carry, if they carry one.
pub(super) fn push_body(outputs: &[Output]) -> Option<Value> {
    outputs.iter().find_map(|output| match output {
        Output::Request {
            request: Request::Push { body },
        } => Some(body.clone()),
        _ => None,
    })
}

/// How many changes a push body carries.
pub(super) fn batch_size(body: &Value) -> usize {
    body["changes"].as_array().map_or(0, Vec::len)
}

/// How many ciphertext bytes a push body carries.
pub(super) fn batch_bytes(body: &Value) -> usize {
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
pub(super) fn verdicts(outputs: &[Output]) -> Vec<VerdictKind> {
    outputs
        .iter()
        .filter_map(|output| match output {
            Output::Verdict { verdict, .. } => Some(*verdict),
            _ => None,
        })
        .collect()
}

/// How many verdicts of one kind the outputs carry.
pub(super) fn count(outputs: &[Output], kind: VerdictKind) -> usize {
    verdicts(outputs)
        .iter()
        .filter(|verdict| **verdict == kind)
        .count()
}

/// The problem codes the outputs carry, in order.
pub(super) fn problems(outputs: &[Output]) -> Vec<String> {
    outputs
        .iter()
        .filter_map(|output| match output {
            Output::Problem { code } => Some(code.clone()),
            _ => None,
        })
        .collect()
}

/// The records the outputs apply, in the order they came.
pub(super) fn applied_records(outputs: &[Output]) -> Vec<RecordWire> {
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
pub(super) fn snapshot(state: &EngineState) -> Vec<Value> {
    let mut records: Vec<&RecordState> = state.records.iter().collect();
    records.sort_by(|a, b| (&a.record_type, &a.id).cmp(&(&b.record_type, &b.id)));
    records
        .into_iter()
        .map(|record| serde_json::to_value(RecordWire::of(record)).expect("a record as JSON"))
        .collect()
}

/// The clock the mapper writes for a record it read at `ms`.
pub(super) fn clock_at(ms: u64) -> String {
    format_clock(&ParsedClock {
        ms,
        counter: 0,
        device: "0000000000000042".to_string(),
    })
    .expect("a clock in range")
}

/// One record as the mapper hands it over: one field, stamped a second before the device's clock.
pub(super) fn wire_record(record_type: &str, id: &str, field: &str, value: Value) -> RecordWire {
    wire_record_at(record_type, id, field, value, NOW_MS - 1_000)
}

/// One record as the mapper hands it over, with its one field stamped at `ms`.
pub(super) fn wire_record_at(
    record_type: &str,
    id: &str,
    field: &str,
    value: Value,
    ms: u64,
) -> RecordWire {
    serde_json::from_value(json!({
        "type": record_type,
        "id": id,
        "fields": { field: [value, clock_at(ms)] },
    }))
    .expect("a record in the wire shape")
}

/// `count` notes, `n0000` to `n{count-1}`, each with one field set to `value`.
pub(super) fn notes(count: usize, field: &str, value: &str) -> Vec<RecordWire> {
    (0..count)
        .map(|n| wire_record("note", &format!("n{n:04}"), field, json!(value)))
        .collect()
}

/// A local edit, as the person makes it.
pub(super) fn edit(device: &mut Device, id: &str, field: &str, value: Value) -> Vec<Output> {
    device.run(Input::Edit {
        record_type: "note".to_string(),
        id: id.to_string(),
        field: field.to_string(),
        value,
    })
}

/// The first device: it turns Sync on, and the relay takes the space and the key bundle.
pub(super) fn create_account(relay: &mut TestRelay, seed: u64) -> Device {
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
pub(super) fn join_device(relay: &TestRelay, seed: u64) -> Device {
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
    second.state.in_flight.push(InFlight {
        blind_id: to_hex(&[3u8; 16]),
        key: RecordKey::new("note", "n0000"),
        version: 1,
    });
    assert_eq!(second.state.in_flight.len(), 1);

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
    assert!(
        second.state.in_flight.is_empty(),
        "the batch in flight is dropped with the space"
    );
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

/// A push reply the relay sent a device, which the device gets at its due operation.
struct DelayedReply {
    due: usize,
    input: Input,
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

    // The newest edit of each field, by its clock: what both devices hold once the run settles. The pool is small
    // (20 records, 2 fields), so the devices edit the same fields and their pushes race.
    let mut newest: BTreeMap<(String, String), (JsonValue, String)> = BTreeMap::new();
    // A device's push reply waits here until it is due. A device prepares again only once its reply is in.
    let mut replies: [Option<DelayedReply>; 2] = [None, None];
    let mut edits = 0usize;
    let mut conflicts = 0usize;
    let mut delayed = 0usize;
    let mut refused = 0usize;
    let mut held = 0usize;
    for op in 0..200 {
        for who in 0..2 {
            if replies[who].as_ref().is_some_and(|reply| reply.due <= op) {
                let reply = replies[who].take().expect("a due reply");
                delayed += 1;
                let outputs = devices[who].answer(&relay, reply.input);
                assert!(
                    problems(&outputs).is_empty(),
                    "seed {seed:#x}: op {op}: a reply left a problem: {:?}",
                    problems(&outputs)
                );
                refused += count(&outputs, VerdictKind::Refused);
                held += count(&outputs, VerdictKind::Held);
            }
        }
        let who = ops.below(2) as usize;
        // Mostly edits and pushes, so the devices push the same few fields while the other is behind them.
        match ops.below(10) {
            0..=3 => {
                let id = format!("n{:04}", ops.below(20));
                let field = if ops.below(2) == 0 { "title" } else { "memo" };
                let value = json!(format!("op {op} value {}", ops.next_u64()));
                let outputs = edit(&mut devices[who], &id, field, value);
                assert_eq!(
                    verdicts(&outputs),
                    vec![VerdictKind::Applied],
                    "seed {seed:#x}: op {op} edits {id}.{field}"
                );
                edits += 1;
                let written = devices[who]
                    .state
                    .record("note", &id)
                    .and_then(|record| record.fields.get(field))
                    .cloned()
                    .expect("an edit sets its field");
                let key = (id, field.to_string());
                let newer = match newest.get(&key) {
                    Some((_, clock)) => compare_clocks(&written.1, clock) == Ordering::Greater,
                    None => true,
                };
                if newer {
                    newest.insert(key, written);
                }
            }
            4 => {
                let outputs = devices[who].sync(&relay);
                refused += count(&outputs, VerdictKind::Refused);
                held += count(&outputs, VerdictKind::Held);
            }
            _ => {
                if replies[who].is_none() {
                    let outputs = devices[who].run(Input::PreparePush);
                    assert!(
                        problems(&outputs).is_empty(),
                        "seed {seed:#x}: op {op}: prepare left a problem: {:?}",
                        problems(&outputs)
                    );
                    if let Some(body) = push_body(&outputs) {
                        // The relay applies the batch at once. The device hears back after 1 to 5 later operations.
                        let due = op + 2 + ops.below(5) as usize;
                        let input = match relay.push(ACCOUNT, &body) {
                            Ok(seqs) => Input::PushAccepted { seqs },
                            Err(Refusal::Stale(ids)) => {
                                conflicts += 1;
                                Input::PushStale { stale: ids }
                            }
                            Err(Refusal::Malformed(rule)) => {
                                panic!(
                                    "seed {seed:#x}: the engine built a push the relay refuses: {rule}"
                                )
                            }
                        };
                        replies[who] = Some(DelayedReply { due, input });
                    }
                }
            }
        }
    }
    // The run is over: every reply still waiting comes in, then rounds run until no device has anything to send.
    for who in 0..2 {
        if let Some(reply) = replies[who].take() {
            delayed += 1;
            let outputs = devices[who].answer(&relay, reply.input);
            refused += count(&outputs, VerdictKind::Refused);
            held += count(&outputs, VerdictKind::Held);
        }
    }
    // A round pulls on both devices, then lets both push. A round that sends nothing ends the run: its pulls all saw
    // the relay's final state, so no device is behind it.
    for _ in 0..MAX_ROUNDS {
        for device in devices.iter_mut() {
            let pulled = device.sync(&relay);
            refused += count(&pulled, VerdictKind::Refused);
            held += count(&pulled, VerdictKind::Held);
        }
        let mut sent = 0;
        for device in devices.iter_mut() {
            let run = device.push_all(&mut relay);
            sent += run.sizes.len();
            conflicts += run.stale;
            refused += count(&run.outputs, VerdictKind::Refused);
            held += count(&run.outputs, VerdictKind::Held);
        }
        if sent == 0 && devices.iter().all(|device| device.state.dirty.is_empty()) {
            break;
        }
    }
    println!(
        "seeded run: seed {seed:#x}, {edits} edits, {conflicts} 409s, {delayed} delayed replies"
    );
    assert_eq!(refused, 0, "seed {seed:#x}: no change was refused");
    assert_eq!(held, 0, "seed {seed:#x}: no change was held");
    assert!(
        conflicts > 0,
        "seed {seed:#x}: a push met a 409, so the race happened"
    );
    for device in &devices {
        assert!(
            device.state.dirty.is_empty(),
            "seed {seed:#x}: nothing is left to send"
        );
        assert!(
            device.state.in_flight.is_empty(),
            "seed {seed:#x}: no batch is out"
        );
    }
    assert_eq!(
        snapshot(&devices[0].state),
        snapshot(&devices[1].state),
        "seed {seed:#x}: both devices hold the same records"
    );
    for ((id, field), (value, clock)) in &newest {
        for device in &devices {
            let held_field = device
                .state
                .record("note", id)
                .and_then(|record| record.fields.get(field));
            assert_eq!(
                held_field,
                Some(&(value.clone(), clock.clone())),
                "seed {seed:#x}: {id}.{field} holds its newest edit"
            );
        }
    }
    println!(
        "seeded run: seed {seed:#x} converged; {} edited fields hold their newest edit on both devices",
        newest.len()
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
    assert!(
        answered.contains(&Output::request(Request::PushReady)),
        "the edit made in flight asks for a push"
    );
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

/// A change as a relay's pull page carries it, from the account that wrote it, in base64url.
pub(super) fn pulled(
    seq: i64,
    blind: &[u8],
    epoch: i64,
    log_head: &[u8],
    ciphertext: &[u8],
    signature: &[u8],
) -> Value {
    json!({
        "seq": seq,
        "blind_id": to_base64url(blind),
        "epoch": epoch,
        "author": ACCOUNT,
        "log_head": to_base64url(log_head),
        "ciphertext": to_base64url(ciphertext),
        "signature": to_base64url(signature),
    })
}

/// A change the owner signs, under `epoch`, over `blind` and `ciphertext` at `log_head`.
pub(super) fn owner_change(
    seed: &[u8],
    space: &[u8],
    epoch: i64,
    log_head: &[u8],
    blind: &[u8],
    ciphertext: &[u8],
) -> Vec<u8> {
    sign_change(
        seed,
        &ChangeFields {
            space_id: space,
            author: ACCOUNT,
            epoch,
            log_head,
            blind_id: blind,
            ciphertext,
            cause: None,
        },
    )
    .expect("the owner signs the change")
}

/// The owner's signing seed and the head of its log, copied out so a test can sign while it drives the device.
pub(super) fn owner_seed_and_head(device: &Device) -> (Vec<u8>, Vec<u8>) {
    let seed = device
        .keys
        .signing_seed()
        .expect("the owner holds its seed")
        .to_vec();
    let head = from_hex(&device.state.log_state.head).expect("the head is hex");
    (seed, head)
}

/// The blind id of a note under the device's epoch-1 index key.
pub(super) fn blind_of(device: &Device, id: &str) -> Vec<u8> {
    let keys = device.keys.epoch(1).expect("the device holds epoch 1");
    blind_id(&keys.index_key, "note", id).expect("a blind id")
}

/// The refusals in the outputs, as (seq, problem), in order.
pub(super) fn refusals(outputs: &[Output]) -> Vec<(Option<i64>, String)> {
    outputs
        .iter()
        .filter_map(|output| match output {
            Output::Verdict {
                verdict: VerdictKind::Refused,
                seq,
                problem,
            } => Some((*seq, problem.clone().unwrap_or_default())),
            _ => None,
        })
        .collect()
}

/// A relay that holds one space made for `account` under an identity drawn from `seed`: a log a relay could
/// substitute for the account's own.
pub(super) fn space_made_under(account: &str, seed: u64) -> TestRelay {
    let mut random = SeededRandom::new(seed);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let on = setup::turn_on(account, PASSWORD, &mut env).expect("turn on");
    let mut relay = TestRelay::default();
    relay
        .create_space(&on.space)
        .expect("the relay takes the space");
    relay.put_bundle(&on.bundle);
    relay
}

#[test]
fn a_log_made_under_another_identity_is_refused_on_join() {
    let mut relay = TestRelay::default();
    create_account(&mut relay, SEED);
    let forged = space_made_under(ACCOUNT, SEED ^ 0xF0F0);
    let unlocked = setup::unlock_with_password(&relay.bundle().to_string(), PASSWORD, ACCOUNT)
        .expect("the password opens the bundle");
    let log: Vec<JsonValue> = forged.log().iter().map(from_serde).collect();
    let mut random = SeededRandom::new(SEED + 3);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let refused = setup::join(
        &unlocked,
        ACCOUNT,
        &log,
        &forged.envelopes_of(ACCOUNT),
        &mut env,
    )
    .err();
    assert_eq!(refused.map(|error| error.code), Some("space-not-yours"));
}

#[test]
fn a_log_whose_owner_is_another_account_is_refused_on_join() {
    let mut relay = TestRelay::default();
    create_account(&mut relay, SEED);
    let other = "acct-tests-2";
    let forged = space_made_under(other, SEED ^ 0x0F0F);
    let unlocked = setup::unlock_with_password(&relay.bundle().to_string(), PASSWORD, ACCOUNT)
        .expect("the password opens the bundle");
    let log: Vec<JsonValue> = forged.log().iter().map(from_serde).collect();
    let mut random = SeededRandom::new(SEED + 3);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let refused = setup::join(
        &unlocked,
        ACCOUNT,
        &log,
        &forged.envelopes_of(other),
        &mut env,
    )
    .err();
    assert_eq!(refused.map(|error| error.code), Some("space-not-yours"));
}

#[test]
fn a_late_push_reply_never_moves_a_blind_id_base_back() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "title", "start"),
    });
    first.push_all(&mut relay);
    // first's edit of n0000 goes out and the relay takes it at seq 21, but the reply is held back.
    edit(&mut first, "n0000", "title", json!("first"));
    let sent = push_body(&first.run(Input::PreparePush)).expect("first's batch");
    let late = relay
        .push(ACCOUNT, &sent)
        .expect("the relay takes first's batch");
    assert_eq!(late, vec![21]);
    // second joins, takes the relay's version and edits the record: its push is based on seq 21 and takes seq 22.
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    edit(&mut second, "n0000", "title", json!("second"));
    assert_eq!(second.push_all(&mut relay).sizes, vec![1]);
    // first pulls the relay's version (seq 22). Then the late reply, for seq 21, arrives.
    first.sync(&relay);
    let blind = to_hex(&blind_of(&first, "n0000"));
    assert_eq!(first.state.seqs.get(&blind), Some(&22));
    first.run(Input::PushAccepted { seqs: late });
    assert_eq!(
        first.state.seqs.get(&blind),
        Some(&22),
        "the late reply keeps the later seq"
    );
    // The next push of n0000 is based on that later seq.
    edit(&mut first, "n0000", "title", json!("third"));
    let next = push_body(&first.run(Input::PreparePush)).expect("the next batch");
    assert_eq!(next["changes"][0]["base_seq"], json!(22));
}

#[test]
fn a_change_that_may_be_behind_blocks_its_record_and_a_refusal_for_good_does_not() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "title", "start"),
    });
    first.push_all(&mut relay);
    edit(&mut first, "n0000", "title", json!("edited"));
    edit(&mut first, "n0001", "title", json!("edited"));
    let (seed, head) = owner_seed_and_head(&first);
    let space = first.state.space_bytes();
    let ciphertext = vec![7u8; 80];
    let ahead = owner_change(
        &seed,
        &space,
        2,
        &head,
        &blind_of(&first, "n0000"),
        &ciphertext,
    );
    let page = json!({
        "changes": [
            // Epoch 2 is one this device holds no keys for, so the change may be behind it: it waits.
            pulled(100, &blind_of(&first, "n0000"), 2, &head, &ciphertext, &ahead),
            // A signature that does not verify is refused for good, and nothing waits on it.
            pulled(101, &blind_of(&first, "n0001"), 1, &head, &ciphertext, &[0u8; 64]),
        ],
        "cursor": 101,
        "more": false,
    });
    let outputs = first.run(Input::Pull { response: page });
    assert_eq!(
        refusals(&outputs),
        vec![
            (Some(100), "unknown-epoch".to_string()),
            (Some(101), "bad-signature".to_string()),
        ]
    );
    let waiting: Vec<(i64, String)> = first
        .state
        .waiting
        .iter()
        .map(|item| (item.seq, item.blind.clone()))
        .collect();
    assert_eq!(waiting, vec![(100, to_hex(&blind_of(&first, "n0000")))]);
    // n0000 is held back, so only n0001 goes out, and n0000 stays dirty.
    let body = push_body(&first.run(Input::PreparePush)).expect("n0001 is sent");
    assert_eq!(batch_size(&body), 1);
    let sent = from_base64url(body["changes"][0]["blind_id"].as_str().expect("a blind id"))
        .expect("base64url");
    assert_eq!(sent, blind_of(&first, "n0001"));
    assert!(
        first
            .state
            .dirty
            .contains_key(&RecordKey::new("note", "n0000"))
    );
}

#[test]
fn an_accepted_push_supersedes_a_change_that_was_waiting_for_its_record() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "title", "start"),
    });
    first.push_all(&mut relay);
    edit(&mut first, "n0000", "title", json!("edited"));
    // n0000's batch is out when a change that may be behind it arrives.
    assert!(push_body(&first.run(Input::PreparePush)).is_some());
    let (seed, head) = owner_seed_and_head(&first);
    let space = first.state.space_bytes();
    let ciphertext = vec![7u8; 80];
    let ahead = owner_change(
        &seed,
        &space,
        2,
        &head,
        &blind_of(&first, "n0000"),
        &ciphertext,
    );
    let page = json!({
        "changes": [pulled(100, &blind_of(&first, "n0000"), 2, &head, &ciphertext, &ahead)],
        "cursor": 100,
        "more": false,
    });
    first.run(Input::Pull { response: page });
    assert_eq!(first.state.waiting.len(), 1);
    // The relay takes the batch at seq 200, later than the waiting change, which it therefore supersedes.
    let answered = first.run(Input::PushAccepted { seqs: vec![200] });
    assert!(problems(&answered).is_empty());
    assert!(first.state.waiting.is_empty());
    assert_eq!(
        first.state.seqs.get(&to_hex(&blind_of(&first, "n0000"))),
        Some(&200)
    );
}

#[test]
fn at_most_1000_changes_wait_and_a_later_one_is_refused_for_good() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let (seed, head) = owner_seed_and_head(&first);
    let space = first.state.space_bytes();
    let ciphertext = vec![7u8; 80];
    // Change n is over its own blind id, under epoch 2, which this device holds no keys for: each may be behind it.
    let change = |n: usize| -> Value {
        let mut blind = [0u8; 16];
        blind[..8].copy_from_slice(&(n as u64).to_be_bytes());
        let signature = owner_change(&seed, &space, 2, &head, &blind, &ciphertext);
        pulled(n as i64 + 1, &blind, 2, &head, &ciphertext, &signature)
    };
    let page: Vec<Value> = (0..1000).map(|n| change(n)).collect();
    first.run(Input::Pull {
        response: json!({ "changes": page, "cursor": 1000, "more": true }),
    });
    assert_eq!(first.state.waiting.len(), 1000);
    let last = json!({ "changes": [change(1000)], "cursor": 1001, "more": false });
    let outputs = first.run(Input::Pull { response: last });
    assert_eq!(
        refusals(&outputs),
        vec![(Some(1001), "unknown-epoch".to_string())]
    );
    assert_eq!(
        first.state.waiting.len(),
        1000,
        "past the cap a waiting change is only refused"
    );
}

#[test]
fn a_record_the_engine_would_not_take_is_refused_alone_and_the_others_apply() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let mut records = notes(2, "title", "good");
    // A float cannot be encoded for a push, and a clock more than a day ahead is refused by the receive rule.
    records.insert(1, wire_record("note", "n0500", "title", json!(1.5)));
    records.insert(
        2,
        wire_record_at(
            "note",
            "n0600",
            "title",
            json!("ahead"),
            NOW_MS + 2 * DAY_MS,
        ),
    );
    let outputs = first.run(Input::LocalRecords { records });
    let refused: Vec<(String, String)> = outputs
        .iter()
        .filter_map(|output| match output {
            Output::LocalRefused { id, problem, .. } => Some((id.clone(), problem.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(
        refused,
        vec![
            ("n0500".to_string(), "invalid-json-value".to_string()),
            ("n0600".to_string(), "clock-ahead".to_string()),
        ]
    );
    assert_eq!(verdicts(&outputs), vec![VerdictKind::Applied]);
    assert!(first.state.record("note", "n0500").is_none());
    assert!(first.state.record("note", "n0600").is_none());
    assert_eq!(first.state.dirty.len(), 2, "the two good records are dirty");
    let body = push_body(&first.run(Input::PreparePush)).expect("the good records are sent");
    assert_eq!(batch_size(&body), 2);
}

#[test]
fn an_edit_that_cannot_be_encoded_is_refused_and_never_becomes_dirty() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "title", "hello"),
    });
    first.push_all(&mut relay);
    let before = snapshot(&first.state);
    let outputs = edit(&mut first, "n0000", "title", json!(1.5));
    assert_eq!(outputs, vec![Output::refused(None, "invalid-json-value")]);
    assert!(first.state.dirty.is_empty());
    assert_eq!(snapshot(&first.state), before);
}

#[test]
fn a_record_that_fails_to_encrypt_stays_dirty_and_the_rest_of_the_batch_goes() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(3, "title", "hello"),
    });
    let refuse_n0001 =
        |input: &RecordInput<'_>, random: &mut dyn Random| -> Result<EncryptedRecord, SyncError> {
            if input.id == "n0001" {
                return Err(SyncError::new(
                    SyncErrorCode::InvalidInput,
                    "a test refusal",
                ));
            }
            encrypt_record(input, random)
        };
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut first.random,
    };
    let outputs = prepare(&mut first.state, &first.keys, &mut env, &refuse_n0001);
    assert_eq!(problems(&outputs), vec!["invalid-input".to_string()]);
    let body = push_body(&outputs).expect("the other two records are sent");
    assert_eq!(batch_size(&body), 2);
    assert!(
        first
            .state
            .dirty
            .contains_key(&RecordKey::new("note", "n0001"))
    );
    assert_eq!(first.state.in_flight.len(), 2);
}

#[test]
fn a_prepare_while_a_batch_is_in_flight_changes_nothing_and_an_abort_keeps_every_mark() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(3, "title", "hello"),
    });
    push_body(&first.run(Input::PreparePush)).expect("a batch");
    let in_flight = first.state.in_flight.clone();
    assert_eq!(
        problems(&first.run(Input::PreparePush)),
        vec!["push-in-flight".to_string()]
    );
    assert_eq!(
        first.state.in_flight, in_flight,
        "the batch in flight is kept"
    );
    assert_eq!(first.state.dirty.len(), 3);
    assert!(first.run(Input::PushAbort).is_empty());
    assert!(first.state.in_flight.is_empty());
    assert_eq!(first.state.dirty.len(), 3, "an abort keeps every mark");
    let again = push_body(&first.run(Input::PreparePush)).expect("the batch is sent again");
    assert_eq!(batch_size(&again), 3);
}
