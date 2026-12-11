//! The refusal and skip branches the engine's other tests do not reach (OpenJot ADR 0024, decision 6; root ADR 0002,
//! decisions 4 and 11; root ADR 0008, decision 6). A saved state that does not hold together is refused on load, with
//! the reason. A device comparison that cannot run says why. A pull, a recheck, a decision or a local edit that cannot
//! take a change leaves the device as it was, or keeps the change held, waiting or quarantined. The changes come from the
//! account's devices through the in-memory relay, or are signed by hand where the engine's own edit would refuse the
//! record (a value nested too deep, a field that is not a pair) or where a test needs a particular clock.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::exchange_tests::{
    ACCOUNT, DAY_MS, Device, NOW_MS, SEED, SeededRandom, blind_of, clock_at, count, create_account,
    edit, join_device, notes, owner_change, owner_seed_and_head, problems, pulled, push_body,
    refusals, snapshot, verdicts, wire_record,
};
use super::generation_tests::{learn, rotate};
use super::hold_tests::{join_without_envelopes, note_field, run_at};
use super::state::{
    Candidate, ChangeKind, EngineState, EngineStateWire, InFlight, PushMark, RecordKey, RecordWire,
    StateParts, Waiting,
};
use super::test_relay::TestRelay;
use super::{Env, Input, Output, Request, VerdictKind, step};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::jcs::{JsonObject, JsonValue};
use crate::sync::core::log_envelopes::{Envelope, SEALED_BYTES};
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{RecordInput, encrypt_record};
use crate::sync::core::suite::SUITE_1;

/// A generation a restored relay answers under: another one than the account's relay.
const OTHER_GENERATION: &str = "0000000000000000000000000000000b";

/// The device's state as its JSON form, which a test changes in one place and loads again.
fn saved(device: &Device) -> Value {
    serde_json::to_value(&device.state).expect("a state as JSON")
}

/// `base` with one part changed by `change`.
fn altered(base: &Value, change: impl FnOnce(&mut Value)) -> Value {
    let mut wire = base.clone();
    change(&mut wire);
    wire
}

/// Why a saved state is refused on load.
fn refused_on_load(wire: Value) -> String {
    serde_json::from_value::<EngineState>(wire)
        .expect_err("the state is refused")
        .to_string()
}

/// The matched count and the skip reason of the comparison the outputs carry.
fn compared(outputs: &[Output]) -> (Option<usize>, Option<String>) {
    outputs
        .iter()
        .find_map(|output| match output {
            Output::Compared { matched, skipped } => Some((*matched, skipped.clone())),
            _ => None,
        })
        .expect("the comparison reports its outcome")
}

/// The local records the outputs refuse, each as its id and its problem.
fn local_refusals(outputs: &[Output]) -> Vec<(String, String)> {
    outputs
        .iter()
        .filter_map(|output| match output {
            Output::LocalRefused { id, problem, .. } => Some((id.clone(), problem.clone())),
            _ => None,
        })
        .collect()
}

/// A change held, quarantined or pending in an open sync: a note `id` whose field `a` was set a second before NOW.
fn candidate(seq: i64, id: &str, blind: &str) -> Candidate {
    Candidate {
        seq,
        author: ACCOUNT.to_string(),
        kind: ChangeKind::Change,
        record: RecordState {
            record_type: "note".to_string(),
            id: id.to_string(),
            fields: BTreeMap::from([(
                "a".to_string(),
                (JsonValue::Str("held".to_string()), clock_at(NOW_MS - 1_000)),
            )]),
        },
        blind: blind.to_string(),
        cause: None,
        head_n: None,
    }
}

/// A pending change as the saved state writes it: a note `x` whose field `a` was set at `clock`.
fn pending_json(seq: i64, blind: &str, clock: &str) -> Value {
    json!({
        "seq": seq,
        "author": ACCOUNT,
        "kind": "change",
        "record": {"type": "note", "id": "x", "fields": {"a": ["v", clock]}},
        "blind": blind,
        "restore": false,
    })
}

/// A ciphertext that carries the suite byte and a body no key opens, so it fails to decrypt under any key.
fn not_a_ciphertext() -> Vec<u8> {
    let mut sealed = vec![SUITE_1];
    sealed.extend([7u8; 80]);
    sealed
}

/// The relay's envelope of epoch 1 for the account.
fn epoch_one_envelope(relay: &TestRelay) -> Envelope {
    relay
        .envelopes_of(ACCOUNT)
        .into_iter()
        .find(|envelope| envelope.epoch == 1)
        .expect("the relay holds epoch 1's envelope")
}

/// A change the account's owner writes by hand, signed at the owner's current log head, as change `seq`.
fn signed_by_hand(owner: &mut Device, id: &str, fields: &JsonObject, seq: i64) -> Value {
    let (_, head) = owner_seed_and_head(owner);
    signed_at(owner, id, fields, seq, &head)
}

/// A change the account's owner writes by hand, signed at `head`, which the device may not hold. Its fields are encrypted
/// under epoch 1.
fn signed_at(owner: &mut Device, id: &str, fields: &JsonObject, seq: i64, head: &[u8]) -> Value {
    let space = owner.state.space_bytes();
    let device = owner.state.device_id.clone().expect("the device has an id");
    let keys = owner.keys.epoch(1).expect("the owner holds epoch 1");
    let encrypted = encrypt_record(
        &RecordInput {
            space_key: &keys.space_key,
            index_key: &keys.index_key,
            space_id: &space,
            epoch: 1,
            record_type: "note",
            id,
            fields,
            device: &device,
        },
        &mut owner.random,
    )
    .expect("the record encrypts");
    let (seed, _) = owner_seed_and_head(owner);
    let signature = owner_change(
        &seed,
        &space,
        1,
        head,
        &encrypted.blind_id,
        &encrypted.ciphertext,
    );
    pulled(
        seq,
        &encrypted.blind_id,
        1,
        head,
        &encrypted.ciphertext,
        &signature,
    )
}

/// The account's first device with five changes held on a second device: the hold keeps back the five edits of
/// twenty records, as `hold_tests` shows.
fn holding_five(relay: &mut TestRelay) -> Device {
    let mut first = create_account(relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(relay);
    let mut second = join_device(relay, SEED + 10);
    second.sync(relay);
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.push_all(relay);
    assert_eq!(count(&second.sync(relay), VerdictKind::Held), 5);
    second
}

// ---------------------------------------------------------------------------------------------
// A saved state that does not hold together is refused on load (state.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_saved_state_with_a_malformed_identifier_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let base = saved(&owner);
    let cases = vec![
        (
            "a space id of 15 bytes",
            altered(&base, |wire| wire["spaceId"] = json!("00".repeat(15))),
            "the space id is 16 bytes of hex",
        ),
        (
            "a space id that is not hex",
            altered(&base, |wire| wire["spaceId"] = json!("zz".repeat(16))),
            "expected an even-length hexadecimal string",
        ),
        (
            "a clock that is not a clock",
            altered(&base, |wire| wire["clock"] = json!("not-a-clock")),
            "the clock is not a clock",
        ),
        (
            "a trusted key of 31 bytes",
            altered(&base, |wire| {
                wire["bundle"]["trustedSigningKey"] = json!("00".repeat(31))
            }),
            "the trusted signing key is 32 bytes",
        ),
        (
            "a trusted key that is not hex",
            altered(&base, |wire| {
                wire["bundle"]["trustedSigningKey"] = json!("zz".repeat(32))
            }),
            "expected an even-length hexadecimal string",
        ),
        (
            "a device id that is not 16 lowercase hex digits",
            altered(&base, |wire| wire["deviceId"] = json!("ABC")),
            "the device id is 16 lowercase hex digits",
        ),
        (
            "a generation that is not 16 bytes of lowercase hex",
            altered(&base, |wire| wire["generation"] = json!("F".repeat(32))),
            "the generation is 16 bytes of lowercase hex",
        ),
    ];
    for (what, wire, message) in cases {
        assert_eq!(refused_on_load(wire), message, "{what}");
    }
}

#[test]
fn a_saved_state_with_a_malformed_blind_id_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let base = saved(&owner);
    let clock = clock_at(NOW_MS - 1_000);
    let cases = vec![
        (
            "a seq kept under a short blind id",
            altered(&base, |wire| wire["seqs"] = json!({"zz": 3})),
            "a blind id is 16 bytes of hex",
        ),
        (
            "a booked seq under a short blind id",
            altered(&base, |wire| wire["syncSeqs"] = json!({"zz": 3})),
            "a booked blind id is 16 bytes of hex",
        ),
        (
            "an in-flight record under a short blind id",
            altered(
                &base,
                |wire| {
                    wire["inFlight"] =
                        json!([{"blindId": "zz", "type": "note", "id": "x", "version": 1}])
                },
            ),
            "an in-flight blind id is 16 bytes of hex",
        ),
        (
            "a waiting change under a short blind id",
            altered(&base, |wire| {
                wire["waiting"] = json!([{"seq": 3, "blind": "zz"}])
            }),
            "a waiting blind id is 16 bytes of hex",
        ),
        (
            "a pending change under a short blind id",
            altered(&base, |wire| {
                wire["pending"] = json!([pending_json(3, "zz", &clock)])
            }),
            "a candidate's blind id is 16 bytes of hex",
        ),
    ];
    for (what, wire, message) in cases {
        assert_eq!(refused_on_load(wire), message, "{what}");
    }
}

#[test]
fn a_saved_state_with_a_change_or_record_that_breaks_its_rules_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let base = saved(&owner);
    let good = clock_at(NOW_MS - 1_000);
    let note = |clock: &str| json!({"type": "note", "id": "x", "fields": {"a": ["v", clock]}});
    let cases = vec![
        (
            "a pending change whose field has no clock",
            altered(&base, |wire| {
                wire["pending"] = json!([pending_json(3, "", "not-a-clock")])
            }),
            "field a is not a [value, clock] pair",
        ),
        (
            "a record whose field has no clock",
            altered(&base, |wire| wire["records"] = json!([note("not-a-clock")])),
            "field a is not a [value, clock] pair",
        ),
        (
            "two records under one type and id",
            altered(&base, |wire| {
                wire["records"] = json!([note(&good), note(&good)])
            }),
            "a record appears twice",
        ),
        (
            "a record dirty twice",
            altered(&base, |wire| {
                wire["dirty"] = json!([
                    {"type": "note", "id": "x", "version": 1},
                    {"type": "note", "id": "x", "version": 2}
                ])
            }),
            "a record is dirty twice",
        ),
        (
            "a dirty version past the last one given",
            altered(&base, |wire| {
                wire["dirty"] = json!([{"type": "note", "id": "x", "version": 4}]);
                wire["dirtyVersions"] = json!(3);
            }),
            "a dirty version is past the last one given",
        ),
        (
            "a record with two push marks",
            altered(&base, |wire| {
                wire["pushMarks"] = json!([
                    {"type": "note", "id": "x", "restore": false},
                    {"type": "note", "id": "x", "restore": true}
                ])
            }),
            "a record has two push marks",
        ),
    ];
    for (what, wire, message) in cases {
        assert_eq!(refused_on_load(wire), message, "{what}");
    }
}

#[test]
fn a_saved_state_with_a_malformed_envelope_or_written_entry_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let base = saved(&owner);
    let sealed = to_base64url(&[0u8; SEALED_BYTES]);
    let cases = vec![
        (
            "an epoch envelope that is not 113 bytes",
            altered(&base, |wire| {
                wire["envelopes"] = json!([{"epoch": 9, "sealed": "AAAA"}])
            }),
            "an envelope is 113 bytes of base64url",
        ),
        (
            "an epoch with two envelopes",
            altered(&base, |wire| {
                wire["envelopes"] = json!([
                    {"epoch": 9, "sealed": sealed.clone()},
                    {"epoch": 9, "sealed": sealed.clone()}
                ])
            }),
            "an epoch has two envelopes",
        ),
        (
            "a written envelope that is not 113 bytes",
            altered(&base, |wire| {
                wire["writtenEnvelopes"] = json!([
                    {"n": 0, "envelopes": [{"recipient": ACCOUNT, "epoch": 1, "sealed": "AAAA"}]}
                ])
            }),
            "an envelope is 113 bytes of base64url",
        ),
        (
            "an entry written twice",
            altered(&base, |wire| {
                wire["writtenEnvelopes"] = json!([
                    {"n": 0, "envelopes": []},
                    {"n": 0, "envelopes": []}
                ])
            }),
            "an entry is written twice",
        ),
    ];
    for (what, wire, message) in cases {
        assert_eq!(refused_on_load(wire), message, "{what}");
    }
}

#[test]
fn a_saved_state_whose_log_or_remembered_head_does_not_hold_together_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let base = saved(&owner);
    let cases = vec![
        (
            "a log with no entries",
            altered(&base, |wire| wire["log"] = json!([])),
            "the log does not replay: no-genesis",
        ),
        (
            "a remembered head that is not in the log",
            altered(&base, |wire| {
                wire["remembered"] = json!({"n": 7, "head": "00".repeat(32)})
            }),
            "the log does not replay: forked",
        ),
    ];
    for (what, wire, message) in cases {
        assert_eq!(refused_on_load(wire), message, "{what}");
    }
}

#[test]
fn a_saved_state_remembering_an_older_head_of_its_log_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    // A rotation makes the log two entries long, so the genesis entry is an older head the device could remember.
    rotate(&mut relay, &mut owner);
    let genesis_head = owner.state.known_heads[0].clone();
    let mut wire = saved(&owner);
    wire["remembered"] = json!({"n": 0, "head": genesis_head});
    assert_eq!(
        refused_on_load(wire),
        "the remembered head is not the head of the log the state holds"
    );
}

#[test]
fn a_saved_state_whose_known_heads_are_not_the_hashes_of_its_log_is_refused_on_load() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let mut wire = saved(&owner);
    wire["knownHeads"] = json!([]);
    assert_eq!(
        refused_on_load(wire),
        "knownHeads are not the hashes of the log's entries"
    );
}

#[test]
fn a_deleted_saved_state_reloads_as_deleted_and_a_state_saved_before_the_field_as_not() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let mut deleted_wire = saved(&owner);
    deleted_wire["deleted"] = json!(true);
    let deleted: EngineState =
        serde_json::from_value(deleted_wire).expect("a deleted saved state loads");
    assert!(deleted.deleted, "the saved state is deleted");
    let mut old_wire = saved(&owner);
    old_wire
        .as_object_mut()
        .expect("the saved state is an object")
        .remove("deleted");
    let old: EngineState =
        serde_json::from_value(old_wire).expect("a state saved before the field existed loads");
    assert!(!old.deleted, "a state saved before the field is not deleted");
}

#[test]
fn a_deleted_state_saved_through_the_wire_form_reloads_deleted_and_warns_on_a_pull() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.state.deleted = true;
    let wire = EngineStateWire::from(owner.state.clone());
    let text = serde_json::to_string(&wire).expect("the deleted state as JSON");
    let mut restored: EngineState =
        serde_json::from_str(&text).expect("the saved deleted state loads");
    assert!(restored.deleted, "the reloaded state is still deleted");
    let mut random = SeededRandom::new(SEED);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let outputs = step(
        &mut restored,
        &mut owner.keys,
        Input::Pull {
            response: json!({"changes": [], "cursor": 0, "more": false}),
        },
        &mut env,
    );
    assert_eq!(outputs, vec![Output::warned("space-deleted")]);
}

#[test]
fn local_records_on_a_deleted_state_are_each_refused_and_change_nothing() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.run(Input::LocalRecords {
        records: notes(1, "title", "kept"),
    });
    owner.state.deleted = true;
    let before = owner.state.clone();
    let outputs = owner.run(Input::LocalRecords {
        records: notes(2, "title", "later"),
    });
    assert_eq!(
        outputs,
        vec![
            Output::LocalRefused {
                record_type: "note".to_string(),
                id: "n0000".to_string(),
                problem: "space-deleted".to_string(),
            },
            Output::LocalRefused {
                record_type: "note".to_string(),
                id: "n0001".to_string(),
                problem: "space-deleted".to_string(),
            },
        ]
    );
    assert_eq!(owner.state, before, "a refused local-records batch changes nothing");
}

#[test]
fn a_written_envelope_of_another_length_is_refused_by_the_state_constructor() {
    let mut relay = TestRelay::default();
    let owner = create_account(&mut relay, SEED);
    let parts = StateParts {
        me: ACCOUNT.to_string(),
        space_id: owner.state.space_id.clone(),
        log: owner.state.log.clone(),
        clock: owner.state.clock.clone(),
        written_envelopes: BTreeMap::from([(
            0,
            vec![Envelope {
                recipient: ACCOUNT.to_string(),
                epoch: 1,
                sealed: vec![0u8; 100],
            }],
        )]),
        ..StateParts::default()
    };
    assert_eq!(
        EngineState::from_parts(parts).expect_err("a 100-byte envelope is refused"),
        "a written envelope is 113 bytes"
    );
}

#[test]
fn a_saved_state_holding_every_kind_of_open_state_reads_back_equal() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.run(Input::LocalRecords {
        records: notes(2, "a", "start"),
    });
    let blind = to_hex(&[3u8; 16]);
    let sealed = vec![5u8; SEALED_BYTES];
    owner.state.generation = Some(format!("{}1", "0".repeat(31)));
    owner.state.held.push(40);
    owner.state.held_changes.push(candidate(40, "held", &blind));
    owner.state.quarantined.push(41);
    owner
        .state
        .quarantined_changes
        .push(candidate(41, "quarantined", &to_hex(&[6u8; 16])));
    owner.state.pending.push(candidate(42, "pending", ""));
    owner.state.waiting.push(Waiting {
        seq: 43,
        blind: to_hex(&[4u8; 16]),
        change: Some(json!({"seq": 43})),
    });
    owner.state.waiting.push(Waiting {
        seq: 44,
        blind: to_hex(&[5u8; 16]),
        change: None,
    });
    owner.state.seqs.insert(blind.clone(), 40);
    owner.state.in_flight.push(InFlight {
        blind_id: blind.clone(),
        key: RecordKey::new("note", "n0000"),
        version: 1,
    });
    owner.state.push_marks.insert(
        RecordKey::new("note", "n0001"),
        PushMark {
            base_seq: Some(40),
            restore: true,
        },
    );
    owner.state.push_marks.insert(
        RecordKey::new("note", "n0000"),
        PushMark {
            base_seq: None,
            restore: false,
        },
    );
    owner.state.sync_from = Some(0);
    owner.state.sync_point = Some(9);
    owner.state.sync_seqs.insert(blind.clone(), Some(7));
    owner.state.sync_seqs.insert(to_hex(&[6u8; 16]), None);
    owner.state.envelopes.insert(9, to_base64url(&sealed));
    owner.state.written_envelopes.insert(
        7,
        vec![Envelope {
            recipient: "acct-other".to_string(),
            epoch: 9,
            sealed: sealed.clone(),
        }],
    );
    owner.state.point = 9;
    owner.state.highest_seq = 12;
    owner.state.clean_since_push = true;
    owner.state.log_due = true;
    let text = serde_json::to_string(&owner.state).expect("the state as JSON");
    let back: EngineState =
        serde_json::from_str(&text).expect("a state with every kind of open state loads");
    assert_eq!(back, owner.state);
    assert_eq!(
        serde_json::to_string(&back).expect("the state as JSON again"),
        text
    );
}

// ---------------------------------------------------------------------------------------------
// A device comparison that cannot run says why (compare.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_device_without_a_device_id_cannot_compare() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    learn(&mut owner, &relay);
    let mut wire = saved(&owner);
    wire["deviceId"] = Value::Null;
    owner.state = serde_json::from_value(wire).expect("a state without a device id loads");
    assert_eq!(
        compared(&owner.run(Input::Compare)),
        (None, Some("no-device".to_string()))
    );
}

#[test]
fn a_device_that_has_not_learned_its_generation_cannot_compare() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    assert!(
        owner.state.generation.is_none(),
        "a new device has learned no generation"
    );
    let before = owner.state.clone();
    assert_eq!(
        compared(&owner.run(Input::Compare)),
        (None, Some("no-generation".to_string()))
    );
    assert_eq!(owner.state, before, "a skipped comparison changes nothing");
}

#[test]
fn a_comparison_is_skipped_while_a_change_is_held() {
    let mut relay = TestRelay::default();
    let mut second = holding_five(&mut relay);
    learn(&mut second, &relay);
    assert_eq!(
        compared(&second.run(Input::Compare)),
        (None, Some("held".to_string()))
    );
}

#[test]
fn a_comparison_is_skipped_while_a_change_waits_for_keys() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut third = join_without_envelopes(&relay, SEED + 20);
    learn(&mut third, &relay);
    third.sync(&relay);
    assert_eq!(third.state.waiting.len(), 20);
    assert_eq!(
        compared(&third.run(Input::Compare)),
        (None, Some("waiting".to_string()))
    );
}

#[test]
fn a_comparison_is_skipped_while_a_change_is_quarantined() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let ahead = NOW_MS + 2 * DAY_MS;
    run_at(
        &mut second,
        Input::Edit {
            record_type: "note".to_string(),
            id: "n0000".to_string(),
            field: "a".to_string(),
            value: json!("future"),
        },
        ahead,
    );
    second.push_all(&mut relay);
    first.sync(&relay);
    assert_eq!(first.state.quarantined.len(), 1);
    assert_eq!(
        compared(&first.run(Input::Compare)),
        (None, Some("quarantined".to_string()))
    );
}

#[test]
fn a_comparison_is_skipped_while_a_sync_is_open() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(3, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    edit(&mut second, "n0000", "a", json!("second"));
    edit(&mut second, "n0001", "a", json!("second"));
    second.push_all(&mut relay);
    // The relay's next page holds one of the two new changes and says that more follow, so the sync stays open.
    let page = relay.pull(first.state.highest_seq, 1);
    assert_eq!(page["more"], json!(true));
    first.run(Input::Pull { response: page });
    assert!(first.state.sync_from.is_some());
    assert_eq!(
        compared(&first.run(Input::Compare)),
        (None, Some("open-sync".to_string()))
    );
}

#[test]
fn a_saved_record_that_cannot_be_hashed_skips_the_comparison_and_writes_nothing() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    // A saved state can hold a float, which no change can carry, so the records have no hash.
    let mut wire = saved(&first);
    wire["records"][0]["fields"]["a"][0] = json!(1.5);
    first.state = serde_json::from_value(wire).expect("a saved state with a float loads");
    assert_eq!(
        compared(&first.run(Input::Compare)),
        (None, Some("bad-state".to_string()))
    );
    let device = first.state.device_id.clone().expect("the device has an id");
    assert!(first.state.record("sync.device", &device).is_none());
}

#[test]
fn a_comparison_at_a_time_that_is_not_whole_milliseconds_writes_nothing() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    let before = first.state.clone();
    let outputs = run_at(&mut first, Input::Compare, 1u64 << 53);
    assert_eq!(problems(&outputs), vec!["invalid-input".to_string()]);
    assert_eq!(first.state, before, "the device record is not written");
}

#[test]
fn other_devices_at_another_point_or_generation_are_neither_counted_nor_compared() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(3, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    let generation = first
        .state
        .generation
        .clone()
        .expect("the device learned its generation");
    let point = first.state.point;
    // Two other devices' records, whose state hashes differ from this device's: one at another point, one at another
    // generation. Neither is of this device's generation and point, so neither is counted or compared.
    let other = |id: &str, generation: &str, point: i64| RecordState {
        record_type: "sync.device".to_string(),
        id: id.to_string(),
        fields: BTreeMap::from([
            (
                "point".to_string(),
                (JsonValue::Int(point), clock_at(NOW_MS - 1_000)),
            ),
            (
                "generation".to_string(),
                (
                    JsonValue::Str(generation.to_string()),
                    clock_at(NOW_MS - 1_000),
                ),
            ),
            (
                "state_hash".to_string(),
                (JsonValue::Str("00".repeat(32)), clock_at(NOW_MS - 1_000)),
            ),
        ]),
    };
    first
        .state
        .put_record(other("aaaaaaaaaaaaaaaa", &generation, point + 1));
    first
        .state
        .put_record(other("bbbbbbbbbbbbbbbb", &"ff".repeat(16), point));
    let outputs = first.run(Input::Compare);
    assert_eq!(compared(&outputs), (Some(0), None));
    assert!(problems(&outputs).is_empty(), "no disagreement is reported");
}

/// Another device's `sync.device` record with the given generation, point and state hash, as a comparison reads it.
fn other_device(id: &str, generation: &str, point: i64, state_hash: &str) -> RecordState {
    RecordState {
        record_type: "sync.device".to_string(),
        id: id.to_string(),
        fields: BTreeMap::from([
            (
                "point".to_string(),
                (JsonValue::Int(point), clock_at(NOW_MS - 1_000)),
            ),
            (
                "generation".to_string(),
                (
                    JsonValue::Str(generation.to_string()),
                    clock_at(NOW_MS - 1_000),
                ),
            ),
            (
                "state_hash".to_string(),
                (
                    JsonValue::Str(state_hash.to_string()),
                    clock_at(NOW_MS - 1_000),
                ),
            ),
        ]),
    }
}

#[test]
fn a_comparison_is_skipped_until_a_pull_settles_after_the_last_push() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    assert!(
        !first.state.clean_since_push,
        "the accepted push leaves the device unsettled"
    );
    assert!(
        first.state.dirty.is_empty(),
        "the accepted push cleared the record"
    );
    assert_eq!(
        compared(&first.run(Input::Compare)),
        (None, Some("unsettled".to_string()))
    );
}

#[test]
fn a_comparison_is_skipped_while_a_record_is_dirty() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    edit(&mut first, "n0000", "a", json!("edited"));
    assert!(
        first.state.clean_since_push,
        "the last pull settled after the push"
    );
    assert!(!first.state.dirty.is_empty(), "the edit waits to be pushed");
    assert_eq!(
        compared(&first.run(Input::Compare)),
        (None, Some("dirty".to_string()))
    );
}

#[test]
fn a_device_comparison_reports_a_disagreeing_device_of_its_generation_and_point() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(3, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    let generation = first
        .state
        .generation
        .clone()
        .expect("the device learned its generation");
    let point = first.state.point;
    // Another device of this generation and point, whose state hash is not this device's: the comparison reports it.
    first.state.put_record(other_device(
        "cccccccccccccccc",
        &generation,
        point,
        &"00".repeat(32),
    ));
    let outputs = first.run(Input::Compare);
    assert_eq!(problems(&outputs), vec!["devices-disagree".to_string()]);
    assert!(
        !outputs
            .iter()
            .any(|output| matches!(output, Output::Compared { .. })),
        "a disagreement gives no count"
    );
}

// ---------------------------------------------------------------------------------------------
// The person's decisions on a held sync (decide.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn approving_or_denying_with_nothing_held_changes_nothing() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(2, "a", "start"),
    });
    first.push_all(&mut relay);
    let before = snapshot(&first.state);
    assert!(first.run(Input::Approve).is_empty());
    assert!(first.run(Input::Deny).is_empty());
    assert_eq!(snapshot(&first.state), before);
    assert!(first.state.dirty.is_empty());
}

#[test]
fn a_denial_whose_clock_the_device_now_refuses_keeps_each_change_held() {
    let mut relay = TestRelay::default();
    let mut second = holding_five(&mut relay);
    let held = second.state.held.clone();
    let before = snapshot(&second.state);
    // The device's clock is two days behind the held changes: each denial refuses its clock, so each change stays held.
    let outputs = run_at(&mut second, Input::Deny, NOW_MS - 2 * DAY_MS);
    let refused = refusals(&outputs);
    assert_eq!(
        refused.iter().map(|(seq, _)| *seq).collect::<Vec<_>>(),
        held.iter().map(|seq| Some(*seq)).collect::<Vec<_>>()
    );
    assert!(refused.iter().all(|(_, problem)| problem == "clock-ahead"));
    assert_eq!(second.state.held, held);
    assert_eq!(second.state.held_changes.len(), 5);
    assert_eq!(
        snapshot(&second.state),
        before,
        "the records are as they were"
    );
    assert!(!outputs.contains(&Output::request(Request::PushReady)));
}

#[test]
fn a_denial_at_a_time_that_is_not_whole_milliseconds_keeps_each_change_held() {
    let mut relay = TestRelay::default();
    let mut second = holding_five(&mut relay);
    let outputs = run_at(&mut second, Input::Deny, 1u64 << 53);
    let refused = refusals(&outputs);
    assert_eq!(refused.len(), 5);
    assert!(
        refused
            .iter()
            .all(|(_, problem)| problem == "invalid-input")
    );
    assert_eq!(second.state.held.len(), 5);
    assert_eq!(second.state.held_changes.len(), 5);
}

// ---------------------------------------------------------------------------------------------
// The recheck of quarantined and waiting changes (recheck.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_waiting_entry_saved_without_its_change_stays_waiting_through_a_recheck() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let mut wire = saved(&owner);
    wire["waiting"] = json!([{"seq": 7, "blind": "00".repeat(16)}]);
    owner.state = serde_json::from_value(wire).expect("a saved waiting entry loads");
    assert_eq!(
        owner.run(Input::Recheck),
        vec![Output::Apply {
            records: Vec::new()
        }]
    );
    assert_eq!(
        owner.state.waiting.len(),
        1,
        "without its change it cannot be checked again"
    );
}

#[test]
fn a_waiting_entry_whose_saved_change_does_not_validate_is_refused_and_dropped() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let mut wire = saved(&owner);
    wire["waiting"] = json!([{"seq": 7, "blind": "00".repeat(16), "change": {}}]);
    owner.state = serde_json::from_value(wire).expect("a saved waiting entry loads");
    let outputs = owner.run(Input::Recheck);
    assert_eq!(
        refusals(&outputs),
        vec![(Some(7), "invalid-input".to_string())]
    );
    assert!(owner.state.waiting.is_empty());
}

#[test]
fn a_waiting_change_that_does_not_decrypt_is_refused_for_good_once_its_keys_arrive() {
    let mut relay = TestRelay::default();
    let first = create_account(&mut relay, SEED);
    let (seed, head) = owner_seed_and_head(&first);
    let space = first.state.space_bytes();
    let blind = blind_of(&first, "n0000");
    let garbage = not_a_ciphertext();
    let signature = owner_change(&seed, &space, 1, &head, &blind, &garbage);
    let page = json!({
        "changes": [pulled(9, &blind, 1, &head, &garbage, &signature)],
        "cursor": 9,
        "more": false,
    });
    let mut third = join_without_envelopes(&relay, SEED + 20);
    third.run(Input::Pull { response: page });
    assert_eq!(
        third.state.waiting.len(),
        1,
        "without its keys the change may be behind them"
    );
    // Still without its keys, a recheck keeps the change waiting.
    assert!(refusals(&third.run(Input::Recheck)).is_empty());
    assert_eq!(third.state.waiting.len(), 1);
    let envelope = epoch_one_envelope(&relay);
    third.run(Input::Envelope {
        epoch: json!(1),
        envelope: json!(to_base64url(&envelope.sealed)),
    });
    assert_eq!(
        refusals(&third.run(Input::Recheck)),
        vec![(Some(9), "authentication-failed".to_string())]
    );
    assert!(third.state.waiting.is_empty());
}

#[test]
fn a_waiting_change_whose_clock_is_a_day_ahead_when_checked_again_is_quarantined_then_released() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let fields: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("waited".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 1_000)),
        ]),
    )];
    let change = signed_by_hand(&mut first, "waited", &fields, 9);
    let mut third = join_without_envelopes(&relay, SEED + 20);
    third.run(Input::Pull {
        response: json!({"changes": [change], "cursor": 9, "more": false}),
    });
    assert_eq!(third.state.waiting.len(), 1);
    let envelope = epoch_one_envelope(&relay);
    third.run(Input::Envelope {
        epoch: json!(1),
        envelope: json!(to_base64url(&envelope.sealed)),
    });
    // Checked two days before the change's clock, the device refuses that clock, so the change is
    // quarantined — with no verdict: a recheck verdicts only a change that leaves the parked state for
    // good, and this one only moved from waiting to the quarantine (#1554, item 2).
    let early = run_at(&mut third, Input::Recheck, NOW_MS - 2 * DAY_MS);
    assert!(refusals(&early).is_empty());
    assert_eq!(third.state.quarantined, vec![9]);
    assert!(third.state.waiting.is_empty());
    // Once the device's clock is within a day of it, the recheck releases the change and applies it.
    let released = run_at(&mut third, Input::Recheck, NOW_MS);
    assert_eq!(count(&released, VerdictKind::Applied), 1);
    assert!(third.state.quarantined.is_empty());
    assert_eq!(
        note_field(&third.state, "waited", "a"),
        Some(json!("waited"))
    );
}

// ---------------------------------------------------------------------------------------------
// A new storage generation (generation.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_generation_that_is_absent_or_malformed_changes_nothing() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let before = owner.state.clone();
    assert!(owner.run(Input::Generation { generation: None }).is_empty());
    assert_eq!(
        owner.run(Input::Generation {
            generation: Some("F".repeat(32)),
        }),
        vec![Output::refused(None, "bad-generation")]
    );
    assert_eq!(owner.state, before);
}

// ---------------------------------------------------------------------------------------------
// The steps that are not a pull page (steps.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_membership_log_that_is_not_a_list_is_refused_as_bad_shape() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    assert_eq!(
        owner.run(Input::Log { entries: json!({}) }),
        vec![Output::refused(None, "bad-shape")]
    );
}

#[test]
fn a_membership_log_held_for_a_restore_with_a_malformed_entry_is_refused_as_bad_shape() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    learn(&mut owner, &relay);
    // A restored relay answers under another generation, so the device's log is due to be appended again.
    owner.run(Input::Generation {
        generation: Some(OTHER_GENERATION.to_string()),
    });
    assert!(owner.state.log_due);
    // The relay's log replays as far as it goes, so only the re-append's own check refuses the third
    // entry (review of #1504).
    let genesis = relay.log()[0].clone();
    assert_eq!(
        owner.run(Input::Log {
            entries: json!([genesis.clone(), genesis, {}])
        }),
        vec![Output::refused(None, "bad-shape")]
    );
    assert!(owner.state.log_due, "the device is still due its log");
}

#[test]
fn an_envelope_with_a_bad_epoch_or_text_is_refused_and_opens_no_keys() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let epochs = owner.keys.epochs();
    assert_eq!(
        owner.run(Input::Envelope {
            epoch: json!("1"),
            envelope: json!(""),
        }),
        vec![Output::refused(None, "unknown-epoch")],
        "an epoch that is not a number"
    );
    assert_eq!(
        owner.run(Input::Envelope {
            epoch: json!(9),
            envelope: json!(""),
        }),
        vec![Output::refused(None, "unknown-epoch")],
        "an epoch the log holds no commitment for"
    );
    assert_eq!(
        owner.run(Input::Envelope {
            epoch: json!(1),
            envelope: json!("!!"),
        }),
        vec![Output::refused(None, "bad-encoding")]
    );
    assert_eq!(owner.keys.epochs(), epochs);
}

#[test]
fn an_envelope_that_does_not_open_is_refused_and_opens_no_keys() {
    let mut relay = TestRelay::default();
    create_account(&mut relay, SEED);
    let mut third = join_without_envelopes(&relay, SEED + 20);
    let mut sealed = epoch_one_envelope(&relay).sealed;
    let last = sealed.len() - 1;
    sealed[last] ^= 1;
    assert_eq!(
        third.run(Input::Envelope {
            epoch: json!(1),
            envelope: json!(to_base64url(&sealed)),
        }),
        vec![Output::refused(None, "authentication-failed")]
    );
    assert!(third.keys.epochs().is_empty());
}

#[test]
fn a_device_with_no_bundle_expectation_refuses_every_bundle() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.state.bundle = None;
    assert_eq!(
        owner.run(Input::Bundle {
            bundle: relay.bundle(),
        }),
        vec![Output::refused(None, "bad-bundle")]
    );
    assert!(owner.state.bundle.is_none());
}

#[test]
fn a_bundle_whose_signature_fails_is_refused_and_the_version_it_last_saw_stays() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let before = owner.state.bundle.clone();
    let mut tampered = relay.bundle();
    tampered["version"] = json!(2);
    assert_eq!(
        owner.run(Input::Bundle { bundle: tampered }),
        vec![Output::refused(None, "bad-bundle")]
    );
    assert_eq!(owner.state.bundle, before);
}

#[test]
fn an_edit_at_a_time_that_is_not_whole_milliseconds_changes_nothing() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let before = owner.state.clone();
    let outputs = run_at(
        &mut owner,
        Input::Edit {
            record_type: "note".to_string(),
            id: "n0000".to_string(),
            field: "a".to_string(),
            value: json!("x"),
        },
        1u64 << 53,
    );
    assert_eq!(outputs, vec![Output::refused(None, "invalid-input")]);
    assert_eq!(owner.state, before);
}

#[test]
fn a_local_record_whose_clock_is_not_a_clock_is_refused_and_the_others_apply() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let bad: RecordWire = serde_json::from_value(json!({
        "type": "note",
        "id": "bad",
        "fields": {"title": ["x", "not-a-clock"]},
    }))
    .expect("a record in the wire shape");
    let records = vec![bad, wire_record("note", "good", "title", json!("ok"))];
    let outputs = owner.run(Input::LocalRecords { records });
    assert_eq!(
        local_refusals(&outputs),
        vec![("bad".to_string(), "invalid-input".to_string())]
    );
    assert!(owner.state.record("note", "bad").is_none());
    assert!(owner.state.record("note", "good").is_some());
    assert_eq!(verdicts(&outputs), vec![VerdictKind::Applied]);
}

#[test]
fn a_local_record_the_device_already_holds_unchanged_is_not_marked_dirty() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.run(Input::LocalRecords {
        records: notes(3, "title", "start"),
    });
    owner.push_all(&mut relay);
    assert!(owner.state.dirty.is_empty());
    let outputs = owner.run(Input::LocalRecords {
        records: notes(3, "title", "start"),
    });
    assert_eq!(outputs, vec![Output::applied(None)]);
    assert!(
        owner.state.dirty.is_empty(),
        "the merge leaves the records as they are"
    );
}

#[test]
fn a_local_record_at_a_time_that_is_not_whole_milliseconds_is_refused() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let before = owner.state.clone();
    let outputs = run_at(
        &mut owner,
        Input::LocalRecords {
            records: notes(1, "title", "start"),
        },
        1u64 << 53,
    );
    assert_eq!(
        local_refusals(&outputs),
        vec![("n0000".to_string(), "invalid-input".to_string())]
    );
    assert_eq!(owner.state, before);
}

// ---------------------------------------------------------------------------------------------
// A pull page (pull.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_page_that_says_more_without_moving_the_cursor_is_no_progress() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let outputs = owner.run(Input::Pull {
        response: json!({"changes": [], "cursor": 0, "more": true}),
    });
    assert_eq!(outputs, vec![Output::problem("no-progress")]);
    assert_eq!(owner.state.highest_seq, 0);
    assert!(owner.state.sync_from.is_some(), "the sync stays open");
}

#[test]
fn a_change_the_owner_signed_at_a_log_head_the_device_lacks_is_applied_by_its_current_role() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    // No device of the account has seen this log head. The check judges the change by the owner's role at the device's
    // current head, and an unknown head is only a warning, so the change is applied.
    let fields: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("ahead".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 1_000)),
        ]),
    )];
    let unknown_head = vec![0x5a; 32];
    let change = signed_at(&mut first, "n0000", &fields, 12, &unknown_head);
    let mut second = join_device(&relay, SEED + 10);
    let outputs = second.run(Input::Pull {
        response: json!({"changes": [change], "cursor": 12, "more": false}),
    });
    assert!(refusals(&outputs).is_empty());
    assert_eq!(count(&outputs, VerdictKind::Applied), 1);
    assert!(second.state.waiting.is_empty());
    assert_eq!(
        note_field(&second.state, "n0000", "a"),
        Some(json!("ahead"))
    );
}

#[test]
fn a_change_carrying_another_changes_signature_is_refused_as_a_bad_signature() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let changed: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("changed".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 500)),
        ]),
    )];
    let other: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("other".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 500)),
        ]),
    )];
    let mut forged = signed_by_hand(&mut first, "n0000", &changed, 100);
    let borrowed = signed_by_hand(&mut first, "n0001", &other, 101);
    forged["signature"] = borrowed["signature"].clone();
    let outputs = second.run(Input::Pull {
        response: json!({"changes": [forged], "cursor": 100, "more": false}),
    });
    assert_eq!(
        refusals(&outputs),
        vec![(Some(100), "bad-signature".to_string())]
    );
    assert!(
        second.state.waiting.is_empty(),
        "a change with a forged signature is refused for good, not waited on"
    );
}

#[test]
fn a_page_whose_first_change_is_not_past_the_device_is_rolled_back() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let highest = second.state.highest_seq;
    let (seed, head) = owner_seed_and_head(&first);
    let space = first.state.space_bytes();
    let blind = blind_of(&first, "n0000");
    let ciphertext = not_a_ciphertext();
    let signature = owner_change(&seed, &space, 1, &head, &blind, &ciphertext);
    // The page's first change is seq 15, which the device has passed, so the page is a rollback.
    let page = json!({
        "changes": [pulled(15, &blind, 1, &head, &ciphertext, &signature)],
        "cursor": 25,
        "more": false,
    });
    assert_eq!(
        second.run(Input::Pull { response: page }),
        vec![Output::warned("rolled-back")]
    );
    assert_eq!(second.state.highest_seq, highest);
}

#[test]
fn a_change_whose_fields_are_not_clock_pairs_is_refused_as_invalid_input() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let shapes: Vec<JsonObject> = vec![
        // Not an array at all.
        vec![("a".to_string(), JsonValue::Int(5))],
        // An array with no clock.
        vec![(
            "a".to_string(),
            JsonValue::Array(vec![JsonValue::Str("v".to_string())]),
        )],
        // An array whose clock is not a clock.
        vec![(
            "a".to_string(),
            JsonValue::Array(vec![
                JsonValue::Str("v".to_string()),
                JsonValue::Str("not-a-clock".to_string()),
            ]),
        )],
        // One field a day ahead and one whose clock is not a clock: only the clock check makes this
        // `invalid-input` rather than `clock-ahead` (review of #1504).
        vec![
            (
                "a".to_string(),
                JsonValue::Array(vec![
                    JsonValue::Str("v".to_string()),
                    JsonValue::Str(clock_at(NOW_MS + 2 * DAY_MS)),
                ]),
            ),
            (
                "b".to_string(),
                JsonValue::Array(vec![
                    JsonValue::Str("v".to_string()),
                    JsonValue::Str("not-a-clock".to_string()),
                ]),
            ),
        ],
    ];
    let mut changes = Vec::new();
    for (index, fields) in shapes.iter().enumerate() {
        changes.push(signed_by_hand(
            &mut first,
            &format!("f{index}"),
            fields,
            index as i64 + 1,
        ));
    }
    let mut second = join_device(&relay, SEED + 10);
    let outputs = second.run(Input::Pull {
        response: json!({"changes": changes, "cursor": 4, "more": false}),
    });
    assert_eq!(
        refusals(&outputs),
        vec![
            (Some(1), "invalid-input".to_string()),
            (Some(2), "invalid-input".to_string()),
            (Some(3), "invalid-input".to_string()),
            (Some(4), "invalid-input".to_string()),
        ]
    );
    assert!(second.state.waiting.is_empty());
}

#[test]
fn a_change_that_does_not_decrypt_under_a_key_the_device_holds_is_refused() {
    let mut relay = TestRelay::default();
    let first = create_account(&mut relay, SEED);
    let (seed, head) = owner_seed_and_head(&first);
    let space = first.state.space_bytes();
    let blind = blind_of(&first, "n0000");
    let garbage = not_a_ciphertext();
    let signature = owner_change(&seed, &space, 1, &head, &blind, &garbage);
    let page = json!({
        "changes": [pulled(5, &blind, 1, &head, &garbage, &signature)],
        "cursor": 5,
        "more": false,
    });
    let mut second = join_device(&relay, SEED + 10);
    let outputs = second.run(Input::Pull { response: page });
    assert_eq!(
        refusals(&outputs),
        vec![(Some(5), "authentication-failed".to_string())]
    );
    assert!(second.state.waiting.is_empty());
}

#[test]
fn a_newer_change_for_a_blind_id_replaces_its_quarantined_copy() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let ahead = NOW_MS + 2 * DAY_MS;
    let edit_ahead = |value: &str| Input::Edit {
        record_type: "note".to_string(),
        id: "n0000".to_string(),
        field: "a".to_string(),
        value: json!(value),
    };
    run_at(&mut second, edit_ahead("future"), ahead);
    second.push_all(&mut relay);
    first.sync(&relay);
    assert_eq!(first.state.quarantined, vec![21]);
    // The second device edits the same record again, and its newer change is quarantined too.
    run_at(&mut second, edit_ahead("further"), ahead);
    second.push_all(&mut relay);
    let outputs = first.sync(&relay);
    assert_eq!(
        refusals(&outputs),
        vec![(Some(22), "clock-ahead".to_string())]
    );
    assert_eq!(
        first.state.quarantined,
        vec![22],
        "the newer change replaces the copy it supersedes"
    );
    assert_eq!(
        first
            .state
            .quarantined_changes
            .iter()
            .map(|item| item.seq)
            .collect::<Vec<_>>(),
        vec![22]
    );
}

#[test]
fn a_newer_change_for_a_blind_id_replaces_its_waiting_entry() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut third = join_without_envelopes(&relay, SEED + 20);
    third.sync(&relay);
    assert_eq!(third.state.waiting.len(), 20);
    // n0000 changes again (seq 21) while its first change (seq 1) still waits for keys.
    edit(&mut first, "n0000", "a", json!("again"));
    first.push_all(&mut relay);
    third.sync(&relay);
    let waiting: Vec<i64> = third.state.waiting.iter().map(|item| item.seq).collect();
    assert_eq!(waiting.len(), 20);
    assert!(
        waiting.contains(&21) && !waiting.contains(&1),
        "the newer change replaces the waiting entry it supersedes: {waiting:?}"
    );
}

#[test]
fn a_no_op_for_a_blind_id_with_a_pending_change_supersedes_it() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let changed: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("changed".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 500)),
        ]),
    )];
    // The same value at the clock the device already holds: merging it leaves the device's record as it is.
    let unchanged: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("start".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 1_000)),
        ]),
    )];
    let pending = signed_by_hand(&mut first, "n0000", &changed, 100);
    let echo = signed_by_hand(&mut first, "n0000", &unchanged, 101);
    let outputs = second.run(Input::Pull {
        response: json!({"changes": [pending, echo], "cursor": 101, "more": false}),
    });
    assert_eq!(
        refusals(&outputs),
        vec![(Some(100), "superseded".to_string())]
    );
    assert_eq!(count(&outputs, VerdictKind::Applied), 1);
    assert!(second.state.pending.is_empty());
    assert_eq!(
        note_field(&second.state, "n0000", "a"),
        Some(json!("start"))
    );
    assert!(
        second.state.held.is_empty() && second.state.held_changes.is_empty(),
        "the superseded change is dropped, not kept for the person to decide"
    );
}

#[test]
fn a_pull_at_a_time_that_is_not_whole_milliseconds_refuses_the_change() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let fields: JsonObject = vec![(
        "a".to_string(),
        JsonValue::Array(vec![
            JsonValue::Str("v".to_string()),
            JsonValue::Str(clock_at(NOW_MS - 1_000)),
        ]),
    )];
    let change = signed_by_hand(&mut first, "n0000", &fields, 1);
    let mut second = join_device(&relay, SEED + 10);
    let outputs = run_at(
        &mut second,
        // `more: true` keeps the sync open, so the refusal can only come from checking this page, not
        // from settling it (review of #1504).
        Input::Pull {
            response: json!({"changes": [change], "cursor": 1, "more": true}),
        },
        1u64 << 53,
    );
    assert_eq!(
        refusals(&outputs),
        vec![(Some(1), "invalid-input".to_string())]
    );
    assert!(second.state.record("note", "n0000").is_none());
}

// ---------------------------------------------------------------------------------------------
// The push side (push.rs).
// ---------------------------------------------------------------------------------------------

#[test]
fn a_local_record_too_deep_or_with_a_nul_in_its_type_is_refused_alone() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    let mut nested = json!(1);
    for _ in 0..65 {
        nested = json!([nested]);
    }
    let records = vec![
        wire_record("note", "deep", "title", nested),
        wire_record("no\u{0}te", "nul", "title", json!("x")),
        wire_record("note", "good", "title", json!("ok")),
    ];
    let outputs = owner.run(Input::LocalRecords { records });
    assert_eq!(
        local_refusals(&outputs),
        vec![
            ("deep".to_string(), "invalid-input".to_string()),
            ("nul".to_string(), "invalid-input".to_string()),
        ]
    );
    assert!(owner.state.record("note", "good").is_some());
    assert_eq!(owner.state.dirty.len(), 1, "only the good record is dirty");
}

#[test]
fn a_device_without_a_device_id_cannot_prepare_a_push() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    let mut wire = saved(&owner);
    wire["deviceId"] = Value::Null;
    owner.state = serde_json::from_value(wire).expect("a state without a device id loads");
    let outputs = owner.run(Input::PreparePush);
    assert_eq!(problems(&outputs), vec!["not-set-up".to_string()]);
    assert!(push_body(&outputs).is_none());
}

#[test]
fn a_device_without_epoch_keys_cannot_prepare_a_push() {
    let mut relay = TestRelay::default();
    create_account(&mut relay, SEED);
    let mut third = join_without_envelopes(&relay, SEED + 20);
    third.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    let outputs = third.run(Input::PreparePush);
    assert_eq!(problems(&outputs), vec!["no-epoch-key".to_string()]);
    assert!(push_body(&outputs).is_none());
}

#[test]
fn a_device_holding_an_older_epoch_than_the_log_cannot_prepare_a_push() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.run(Input::LocalRecords {
        records: notes(2, "a", "start"),
    });
    owner.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    rotate(&mut relay, &mut owner);
    // The device takes the new log, which moves the space to epoch 2, but it holds only epoch 1's keys.
    second.run(Input::Log {
        entries: Value::Array(relay.log()),
    });
    edit(&mut second, "n0000", "a", json!("second"));
    let outputs = second.run(Input::PreparePush);
    assert_eq!(problems(&outputs), vec!["no-epoch-key".to_string()]);
    assert!(second.keys.epoch(2).is_none());
}

#[test]
fn a_stale_reply_that_names_a_record_outside_the_batch_is_a_mismatch() {
    let mut relay = TestRelay::default();
    let mut owner = create_account(&mut relay, SEED);
    owner.run(Input::LocalRecords {
        records: notes(2, "a", "start"),
    });
    assert!(
        push_body(&owner.run(Input::PreparePush)).is_some(),
        "a batch of two is in flight"
    );
    let stranger = to_base64url(&[9u8; 16]);
    let outputs = owner.run(Input::PushStale {
        stale: vec![stranger],
    });
    assert_eq!(problems(&outputs), vec!["push-reply-mismatch".to_string()]);
    assert!(outputs.contains(&Output::request(Request::Pull { cursor: 0 })));
    assert_eq!(
        owner.state.dirty.len(),
        2,
        "every record of the batch stays dirty"
    );
    assert!(owner.state.in_flight.is_empty());
}
