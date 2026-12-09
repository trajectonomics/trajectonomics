//! The person's decisions on a held sync, and the rules around them (OpenJot ADR 0024, decision 6; root ADR 0002,
//! decisions 4 and 11): approve and deny, the restore cause the hold exempts, the `sync.*` records the hold never
//! counts, the recheck of quarantined and waiting changes, the pull cap, and the shapes the engine refuses. The
//! changes come from one or two devices of one account through the in-memory relay.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::convert::to_serde;
use super::exchange_tests::{
    ACCOUNT, DAY_MS, Device, MAX_ROUNDS, NOW_MS, PASSWORD, SEED, SeededRandom, blind_of, clock_at,
    count, create_account, edit, join_device, notes, problems, refusals, snapshot, wire_record,
};
use super::pull::MAX_PENDING;
use super::state::{Candidate, ChangeKind, EngineState, RecordKey, RecordOrigin, Waiting};
use super::test_relay::{Refusal, TestRelay};
use super::{Env, Input, Output, VerdictKind, setup, step};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::change::{Cause, ChangeFields, sign_change};
use crate::sync::core::jcs::{JsonObject, JsonValue};
use crate::sync::core::log_rules::Role;
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{EncryptedRecord, blind_id, record_aad, record_key};
use crate::sync::core::suite::seal;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_limits::WIRE_LIMITS;

/// Runs one input at `now_ms`, for the tests that move the device's clock.
pub(super) fn run_at(device: &mut Device, input: Input, now_ms: u64) -> Vec<Output> {
    let mut env = Env {
        now_ms,
        random: &mut device.random,
    };
    step(&mut device.state, &mut device.keys, input, &mut env)
}

/// A device of the account that joins without the epoch envelopes: it holds the identity but no epoch keys.
pub(super) fn join_without_envelopes(relay: &TestRelay, seed: u64) -> Device {
    let mut random = SeededRandom::new(seed);
    let mut env = Env {
        now_ms: NOW_MS,
        random: &mut random,
    };
    let unlocked = setup::unlock_with_password(&relay.bundle().to_string(), PASSWORD, ACCOUNT)
        .expect("the password opens the bundle");
    let log: Vec<JsonValue> = relay.log().iter().map(from_serde).collect();
    let joined = setup::join(&unlocked, ACCOUNT, &log, &[], &mut env).expect("the device joins");
    Device::new(joined.state, joined.keyring, seed + 1)
}

/// A note's field as the JSON value the device holds, or `None` when it lacks the record or the field.
pub(super) fn note_field(state: &EngineState, id: &str, field: &str) -> Option<Value> {
    state
        .record("note", id)?
        .fields
        .get(field)
        .map(|(value, _)| to_serde(value))
}

/// True when the device holds `deleted: true` for the record.
fn is_deleted(state: &EngineState, record_type: &str, id: &str) -> bool {
    state
        .record(record_type, id)
        .and_then(|record| record.fields.get("deleted"))
        .is_some_and(|(value, _)| *value == JsonValue::Bool(true))
}

#[test]
fn approve_applies_the_held_changes_in_seq_order_and_reports_them() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.push_all(&mut relay);

    // Five changes to twenty records are more than a fifth of them, so the second device holds all five.
    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 5);
    let approved = second.run(Input::Approve);
    assert_eq!(count(&approved, VerdictKind::Applied), 5);
    assert!(second.state.held.is_empty() && second.state.held_changes.is_empty());
    let applied = approved
        .iter()
        .find_map(|output| match output {
            Output::Apply { records } => Some(records.len()),
            _ => None,
        })
        .expect("approve reports what it applied");
    assert_eq!(applied, 5);
    assert_eq!(
        note_field(&second.state, "n0004", "a"),
        Some(json!("first"))
    );
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
}

#[test]
fn approve_refuses_a_held_change_whose_author_no_longer_writes_at_the_current_head() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.push_all(&mut relay);

    // Five changes to twenty records are held on the second device, as in the approve test above.
    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 5);

    // The log head the device holds now no longer lets the held changes' author write: the owner's role
    // there is a reader, as a log adopted since the hold could leave it.
    for member in &mut second.state.log_state.members {
        if member.account_id == ACCOUNT {
            member.role = Role::Reader;
        }
    }

    let approved = second.run(Input::Approve);
    assert_eq!(count(&approved, VerdictKind::Applied), 0);
    assert_eq!(refusals(&approved).len(), 5);
    assert!(
        refusals(&approved)
            .iter()
            .all(|(_, problem)| problem == "not-a-writer")
    );
    assert!(second.state.held.is_empty() && second.state.held_changes.is_empty());
    assert_eq!(
        note_field(&second.state, "n0000", "a"),
        Some(json!("start"))
    );
}

#[test]
fn deny_pushes_the_device_s_own_values_again_as_a_restore_and_the_other_device_takes_them() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.push_all(&mut relay);
    assert_eq!(count(&second.sync(&relay), VerdictKind::Held), 5);

    let denied = second.run(Input::Deny);
    assert_eq!(refusals(&denied).len(), 5);
    assert!(
        refusals(&denied)
            .iter()
            .all(|(_, problem)| problem == "denied")
    );
    assert!(second.state.held.is_empty() && second.state.held_changes.is_empty());
    assert!(
        denied
            .iter()
            .any(|output| matches!(output, Output::Request { .. }))
    );

    // The device's own values go back as a restore, since this account is the owner at the log's head.
    let run = second.push_all(&mut relay);
    assert_eq!(run.sizes, vec![5]);
    let body = super::exchange_tests::push_body(&run.outputs).expect("the batch is sent");
    assert!(
        body["changes"]
            .as_array()
            .expect("changes")
            .iter()
            .all(|change| change["cause"] == json!("restore"))
    );

    // The first device takes the restored values, and nothing about them is held.
    let taken = first.sync(&relay);
    assert_eq!(count(&taken, VerdictKind::Held), 0);
    for n in 0..5 {
        assert_eq!(
            note_field(&first.state, &format!("n{n:04}"), "a"),
            Some(json!("start"))
        );
    }
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
}

#[test]
fn a_mass_delete_is_held_and_a_deny_restores_every_record_on_both_devices() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(600, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    for n in 0..600 {
        edit(&mut second, &format!("n{n:04}"), "deleted", json!(true));
    }
    second.push_all(&mut relay);

    // Six hundred deletes are more than 500 and more than a fifth of the 600 records, so the first device holds them.
    let pulled = first.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 600);
    assert_eq!(first.state.held.len(), 600);

    first.run(Input::Deny);
    let run = first.push_all(&mut relay);
    assert_eq!(run.sizes.iter().sum::<usize>(), 600);

    // The second device takes the restore: a restore is exempt from the hold, so nothing is held on it either.
    let taken = second.sync(&relay);
    assert_eq!(count(&taken, VerdictKind::Held), 0);
    assert!(second.state.held.is_empty());
    for device in [&first, &second] {
        assert!((0..600).all(|n| !is_deleted(&device.state, "note", &format!("n{n:04}"))));
    }
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
}

#[test]
fn a_mass_change_to_sync_records_is_never_held() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    let devices: Vec<_> = (0..600)
        .map(|n| wire_record("sync.device", &format!("d{n:04}"), "point", json!(1)))
        .collect();
    first.run(Input::LocalRecords { records: devices });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    for n in 0..600 {
        first.run(Input::Edit {
            record_type: "sync.device".to_string(),
            id: format!("d{n:04}"),
            field: "deleted".to_string(),
            value: json!(true),
        });
    }
    first.push_all(&mut relay);

    // The 600 deletes are sync records, which never count toward the hold (root ADR 0002, decision 4).
    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 0);
    assert!(second.state.held.is_empty());
    assert!((0..600).all(|n| is_deleted(&second.state, "sync.device", &format!("d{n:04}"))));
}

#[test]
fn a_quarantined_change_is_released_by_recheck_once_the_clock_is_within_a_day() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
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

    let pulled = first.sync(&relay);
    assert_eq!(problems(&pulled), Vec::<String>::new());
    assert_eq!(refusals(&pulled)[0].1, "clock-ahead");
    assert_eq!(first.state.quarantined.len(), 1);

    // Still two days ahead of the device's clock: the recheck keeps it.
    run_at(&mut first, Input::Recheck, NOW_MS);
    assert_eq!(first.state.quarantined.len(), 1);

    // Once the device's clock has caught up, the recheck releases it and applies it.
    let released = run_at(&mut first, Input::Recheck, ahead);
    assert_eq!(count(&released, VerdictKind::Applied), 1);
    assert!(first.state.quarantined.is_empty() && first.state.quarantined_changes.is_empty());
    assert_eq!(
        note_field(&first.state, "n0000", "a"),
        Some(json!("future"))
    );
}

#[test]
fn a_local_edit_drops_a_quarantined_copy_before_the_recheck_can_release_it() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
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

    edit(&mut first, "n0000", "a", json!("local"));
    assert!(first.state.quarantined.is_empty());
    let released = run_at(&mut first, Input::Recheck, ahead);
    assert_eq!(count(&released, VerdictKind::Applied), 0);
    assert_eq!(note_field(&first.state, "n0000", "a"), Some(json!("local")));
}

#[test]
fn an_unknown_epoch_change_waits_and_applies_once_the_envelope_arrives() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);

    // The third device has no epoch keys yet, so each change may be behind it: all twenty wait.
    let mut third = join_without_envelopes(&relay, SEED + 20);
    let pulled = third.sync(&relay);
    assert_eq!(refusals(&pulled).len(), 20);
    assert!(
        refusals(&pulled)
            .iter()
            .all(|(_, problem)| problem == "unknown-epoch")
    );
    assert_eq!(third.state.waiting.len(), 20);
    assert!(third.state.record("note", "n0000").is_none());

    // Nothing is sent while the changes wait: the device has no record and no epoch key to seal one with.
    assert!(third.push_all(&mut relay).sizes.is_empty());

    let envelope = relay
        .envelopes_of(ACCOUNT)
        .into_iter()
        .find(|envelope| envelope.epoch == 1)
        .expect("the relay holds the epoch's envelope");
    third.run(Input::Envelope {
        epoch: json!(1),
        envelope: json!(to_base64url(&envelope.sealed)),
    });
    let released = third.run(Input::Recheck);
    assert_eq!(count(&released, VerdictKind::Applied), 20);
    assert!(third.state.waiting.is_empty());
    assert_eq!(note_field(&third.state, "n0000", "a"), Some(json!("start")));

    // Now that the keys are here, an edit to one of the records goes out.
    edit(&mut third, "n0000", "b", json!("third"));
    let run = third.push_all(&mut relay);
    assert_eq!(run.sizes, vec![1]);
}

#[test]
fn a_record_with_a_waiting_change_is_never_pushed() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    edit(&mut second, "n0000", "b", json!("second"));
    // A change for the record may be behind this device, so it is held back until that change resolves.
    second.state.waiting.push(Waiting {
        seq: 999,
        blind: to_hex(&blind_of(&second, "n0000")),
        change: None,
    });
    let run = second.push_all(&mut relay);
    assert!(
        run.sizes.is_empty(),
        "the record with a waiting change is not sent"
    );
}

#[test]
fn a_never_member_change_is_refused_for_good_and_does_not_block_its_record_push() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);

    // An account that is not a member of the log writes a change for a record the first device never made.
    let head = from_hex(&first.state.log_state.head).expect("the head is hex");
    let body = json!({"changes": [{
        "blind_id": to_base64url(&blind_of(&first, "n0009")),
        "base_seq": 0,
        "epoch": 1,
        "log_head": to_base64url(&head),
        "ciphertext": to_base64url(&[7u8; 80]),
        "signature": to_base64url(&[0u8; 64]),
    }]});
    relay
        .push("acc-stranger", &body)
        .expect("the relay takes the change");

    let pulled = second.sync(&relay);
    assert_eq!(refusals(&pulled)[0].1, "not-a-writer");
    assert!(second.state.waiting.is_empty());

    // The refusal is for good, so the record it names is not held back from this device's own push.
    edit(&mut second, "n0009", "a", json!("mine"));
    let run = second.push_all(&mut relay);
    assert_eq!(run.sizes, vec![1]);
}

#[test]
fn a_pull_past_the_pending_cap_ends_with_pull_too_large_and_the_cursor_stays_where_it_began() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    // Building more than 50,000 signed and encrypted changes takes minutes in a debug build, so the open sync is filled
    // directly: the candidates an earlier page of the same sync would have booked. The page that comes next is a
    // real one from the relay, and it is the one that crosses the cap.
    let record = first
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the first device holds the record");
    second.state.pending = (1..=MAX_PENDING as i64)
        .map(|seq| Candidate {
            seq,
            author: ACCOUNT.to_string(),
            kind: ChangeKind::Change,
            record: record.clone(),
            blind: String::new(),
            cause: None,
            head_n: None,
        })
        .collect();
    second.state.sync_from = Some(0);

    let outputs = second.sync(&relay);
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);
    assert!(second.state.pending.is_empty(), "the open sync is dropped");
    assert!(second.state.records.is_empty(), "nothing is applied");
    assert_eq!(
        second.state.highest_seq, 0,
        "the cursor stays where the sync began"
    );
    assert!(second.state.sync_from.is_none());
}

#[test]
fn a_pulled_record_nested_past_the_reading_limit_is_refused_as_invalid_plaintext() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    // A plaintext nested past the reading rule's limit cannot come from `encrypt_record`: it canonicalises the whole
    // plaintext first, and JCS refuses it. So the plaintext is written by hand, sealed under the record's own key and
    // AAD, signed, and pushed through the relay. The pull's reader then refuses it (ADR 0011, decision 3).
    let mut nested = String::from("1");
    for _ in 0..65 {
        nested = format!("[{nested}]");
    }
    let clock = clock_at(NOW_MS - 1_000);
    let device_id = first.state.device_id.clone().expect("the device has an id");
    let text = format!(
        "{{\"device\":\"{device_id}\",\"fields\":{{\"deep\":[{nested},\"{clock}\"]}},\"id\":\"deep\",\"type\":\"note\",\"v\":1}}"
    );
    let space = first.state.space_bytes();
    let keys = first.keys.epoch(1).expect("epoch 1");
    let blind = blind_id(&keys.index_key, "note", "deep").expect("the blind id");
    let key = record_key(&keys.space_key).expect("the record key");
    let aad = record_aad(&space, 1, &blind).expect("the AAD");
    let ciphertext =
        seal(&key, text.as_bytes(), &aad, &mut first.random).expect("the plaintext seals");
    let encrypted = EncryptedRecord {
        blind_id: blind,
        ciphertext,
    };
    let seed = first.keys.signing_seed().expect("the owner signs").to_vec();
    let head = from_hex(&first.state.log_state.head).expect("the head is hex");
    let signature = sign_change(
        &seed,
        &ChangeFields {
            space_id: &space,
            author: ACCOUNT,
            epoch: 1,
            log_head: &head,
            blind_id: &encrypted.blind_id,
            ciphertext: &encrypted.ciphertext,
            cause: None,
        },
    )
    .expect("the change signs");
    let body = json!({"changes": [{
        "blind_id": to_base64url(&encrypted.blind_id),
        "base_seq": 0,
        "epoch": 1,
        "log_head": to_base64url(&head),
        "ciphertext": to_base64url(&encrypted.ciphertext),
        "signature": to_base64url(&signature),
    }]});
    relay
        .push(ACCOUNT, &body)
        .expect("the relay takes the change");

    let mut second = join_device(&relay, SEED + 10);
    let pulled = second.sync(&relay);
    assert_eq!(
        refusals(&pulled),
        vec![(Some(1), "invalid-plaintext".to_string())]
    );
    assert!(second.state.record("note", "deep").is_none());
}

#[test]
fn an_engine_state_saved_before_the_new_fields_still_loads() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(2, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut value = serde_json::to_value(&first.state).expect("the state as JSON");
    let object = value.as_object_mut().expect("an object");
    for key in [
        "generation",
        "point",
        "cleanSincePush",
        "logDue",
        "syncFrom",
        "pushMarks",
    ] {
        object.remove(key);
    }
    let loaded: EngineState =
        serde_json::from_value(value).expect("a state without the new fields loads");
    assert!(loaded.generation.is_none());
    assert_eq!(loaded.point, 0);
    assert!(loaded.push_marks.is_empty());
    assert_eq!(snapshot(&loaded), snapshot(&first.state));
}

#[test]
fn a_record_origin_and_a_numbered_cause_round_trip_through_a_saved_state_and_an_old_state_loads_without_them() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let key = RecordKey::new("note", "n0000");
    let origin = RecordOrigin {
        author: ACCOUNT.to_string(),
        head_n: 1,
    };
    first.state.origins.insert(key.clone(), origin.clone());
    let mut held = first
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the record");
    held.fields.insert("a".to_string(), (from_serde(&json!("held")), clock_at(NOW_MS)));
    first.state.held_changes.push(Candidate {
        seq: 7,
        author: "acct-writer".to_string(),
        kind: ChangeKind::Change,
        record: held,
        blind: String::new(),
        cause: Some(Cause::Entry(2)),
        head_n: Some(2),
    });
    let value = serde_json::to_value(&first.state).expect("the state as JSON");
    let loaded: EngineState =
        serde_json::from_value(value.clone()).expect("a state with origins loads");
    assert_eq!(loaded.origins.get(&key), Some(&origin));
    assert_eq!(loaded.held_changes, first.state.held_changes);
    assert_eq!(snapshot(&loaded), snapshot(&first.state));

    let mut older = value;
    older
        .as_object_mut()
        .expect("an object")
        .remove("origins");
    let loaded: EngineState =
        serde_json::from_value(older).expect("a state without origins loads");
    assert!(loaded.origins.is_empty());
}

#[test]
fn an_aborted_sync_puts_back_the_seq_it_booked_so_a_push_is_not_based_on_it() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let blind = to_hex(&blind_of(&second, "n0000"));
    let known = second.state.seqs[&blind];
    let cursor = second.state.highest_seq;

    // The device edits the record, so the record is dirty, and its push is based on the seq it holds now.
    edit(&mut second, "n0000", "b", json!("second"));
    // The first device changes the record a moment later and pushes it, so the relay's seq for the record moves on.
    run_at(
        &mut first,
        Input::Edit {
            record_type: "note".to_string(),
            id: "n0000".to_string(),
            field: "a".to_string(),
            value: json!("first"),
        },
        NOW_MS + 1_000,
    );
    first.push_all(&mut relay);

    // The page that carries that change arrives while the open sync holds the cap, so the sync ends `pull-too-large`.
    let record = first
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the first device holds the record");
    second.state.pending = (1..=MAX_PENDING as i64)
        .map(|seq| Candidate {
            seq,
            author: ACCOUNT.to_string(),
            kind: ChangeKind::Change,
            record: record.clone(),
            blind: String::new(),
            cause: None,
            head_n: None,
        })
        .collect();
    let outputs = second.run(Input::Pull {
        response: relay.pull(cursor, WIRE_LIMITS.pull_page),
    });
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);
    assert_eq!(second.state.highest_seq, cursor, "the cursor goes back");
    assert_eq!(
        second.state.seqs[&blind], known,
        "the seq the sync booked is put back"
    );
    assert_eq!(
        note_field(&second.state, "n0000", "a"),
        Some(json!("start"))
    );

    // The device's push is based on the seq it held before the sync, which the relay has moved past: a 409.
    let prepared = second.run(Input::PreparePush);
    let body = super::exchange_tests::push_body(&prepared).expect("the edit is sent");
    assert_eq!(body["changes"][0]["base_seq"], json!(known));
    assert!(matches!(relay.push(ACCOUNT, &body), Err(Refusal::Stale(_))));
}

#[test]
fn a_local_edit_made_while_a_sync_is_open_stays_dirty_when_the_sync_aborts() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(2, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    // The first device changes both records, so the relay holds a change for each past the second device's cursor.
    edit(&mut first, "n0000", "a", json!("first"));
    edit(&mut first, "n0001", "a", json!("first"));
    first.push_all(&mut relay);

    // The first page books the change for n0000 and leaves the sync open.
    let cursor = second.state.highest_seq;
    let first_page = relay.pull(cursor, 1);
    assert_eq!(first_page["more"], json!(true));
    let reached = first_page["cursor"]
        .as_i64()
        .expect("the page has a cursor");
    second.run(Input::Pull {
        response: first_page,
    });
    assert!(second.state.sync_from.is_some(), "the sync is open");

    // While the sync is open, the person edits the other record, which is then dirty.
    edit(&mut second, "n0001", "b", json!("second"));
    // The page that carries the change for n0001 arrives with the open sync at the cap, so the sync ends.
    let record = first
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the first device holds the record");
    second
        .state
        .pending
        .extend((1..=MAX_PENDING as i64).map(|seq| Candidate {
            seq,
            author: ACCOUNT.to_string(),
            kind: ChangeKind::Change,
            record: record.clone(),
            blind: String::new(),
            cause: None,
            head_n: None,
        }));
    let outputs = second.run(Input::Pull {
        response: relay.pull(reached, 1),
    });
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);

    // The abort puts back the seqs the sync booked. It does not put back the person's edit: the record stays dirty,
    // and the next push sends it.
    assert!(second.state.dirty.keys().any(|key| key.id == "n0001"));
    let prepared = second.run(Input::PreparePush);
    let body = super::exchange_tests::push_body(&prepared).expect("the edit is sent");
    assert_eq!(body["changes"].as_array().map(Vec::len), Some(1));
}

#[test]
fn a_change_that_leaves_its_record_as_it_is_is_applied_as_it_arrives_and_never_waits_in_the_sync() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    // The second device's own change comes back to it as the relay's latest version of the record. Merging it leaves
    // the record as it is, so it is a no-op.
    edit(&mut second, "n0000", "a", json!("second"));
    second.push_all(&mut relay);
    // Two more changes follow it on the relay, so the echo is not on the last page.
    edit(&mut first, "n0001", "a", json!("first"));
    edit(&mut first, "n0002", "a", json!("first"));
    first.push_all(&mut relay);

    let cursor = second.state.highest_seq;
    let page = relay.pull(cursor, 1);
    assert_eq!(page["more"], json!(true));
    let first_page = second.run(Input::Pull { response: page });
    assert_eq!(count(&first_page, VerdictKind::Applied), 1);
    assert!(
        second.state.pending.is_empty(),
        "the echo is not kept in the open sync"
    );
    assert!(second.state.sync_from.is_some(), "the sync is still open");

    second.pull_pages(&relay, first_page);
    first.sync(&relay);
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
}

#[test]
fn a_later_change_for_a_blind_id_in_an_open_sync_replaces_the_earlier_one() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    // The third device joins before any record exists, so the changes it pulls are creates, which are never no-ops.
    let mut third = join_device(&relay, SEED + 20);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);

    // The relay keeps one change per blind id, so the same change arrives twice, the second time under a later seq.
    let page = relay.pull(0, WIRE_LIMITS.pull_page);
    let earlier = page["changes"][0].clone();
    let earlier_seq = earlier["seq"].as_i64().expect("the change has a seq");
    let mut later = earlier.clone();
    later["seq"] = json!(earlier_seq + 1);
    let both = json!({"changes": [earlier, later], "cursor": earlier_seq + 1, "more": true});
    let first_page = third.run(Input::Pull { response: both });
    assert_eq!(
        refusals(&first_page),
        vec![(Some(earlier_seq), "superseded".to_string())]
    );
    assert_eq!(
        third.state.pending.len(),
        1,
        "one candidate for the blind id"
    );
    assert_eq!(third.state.pending[0].seq, earlier_seq + 1);

    let last = third.run(Input::Pull {
        response: json!({"changes": [], "cursor": earlier_seq + 1, "more": false}),
    });
    assert_eq!(count(&last, VerdictKind::Applied), 1);
    assert!(third.state.pending.is_empty());
    assert_eq!(note_field(&third.state, "n0000", "a"), Some(json!("start")));
}

#[test]
fn a_held_create_denied_on_a_device_without_the_record_becomes_a_tombstone_on_both_devices() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    // The owner edits five of the twenty records the second device holds. Five changes are more than a fifth of twenty,
    // so the owner's changes are held. The owner also creates 600 records the second device does not hold. A create never
    // counts toward the hold, but it is held with its author's other changes, and 600 creates are above the 500 cap.
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.run(Input::LocalRecords {
        records: (20..620)
            .map(|n| wire_record("note", &format!("n{n:04}"), "a", json!("new")))
            .collect(),
    });
    first.push_all(&mut relay);

    let pulled = second.sync(&relay);
    assert_eq!(count(&pulled, VerdictKind::Held), 605);
    assert!((20..620).all(|n| second.state.record("note", &format!("n{n:04}")).is_none()));

    // Denying pushes the device's own values back. The creates have none, so their records go out as tombstones that carry
    // the fields the owner created them with. The five edited records go back as restores.
    second.run(Input::Deny);
    let denied = second.push_all(&mut relay);
    assert_eq!(denied.sizes.iter().sum::<usize>(), 605);
    assert!((20..620).all(|n| is_deleted(&second.state, "note", &format!("n{n:04}"))));

    // Both devices run until neither has anything to send, as the adapter does. The tombstones carry every field the
    // owner holds, so the owner has nothing to push back, and no denied change is held again on either device.
    let mut held = 0;
    for _ in 0..MAX_ROUNDS {
        for device in [&mut first, &mut second] {
            held += count(&device.sync(&relay), VerdictKind::Held);
        }
        let mut sent = 0;
        for device in [&mut first, &mut second] {
            let run = device.push_all(&mut relay);
            sent += run.sizes.len();
            held += count(&run.outputs, VerdictKind::Held);
        }
        if sent == 0 && first.state.dirty.is_empty() && second.state.dirty.is_empty() {
            break;
        }
    }
    assert_eq!(held, 0, "no denied change is held again");
    for device in [&first, &second] {
        assert!((20..620).all(|n| is_deleted(&device.state, "note", &format!("n{n:04}"))));
        assert!((0..5).all(|n| !is_deleted(&device.state, "note", &format!("n{n:04}"))));
        assert_eq!(
            note_field(&device.state, "n0000", "a"),
            Some(json!("start"))
        );
    }
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
}

/// Fills the device's open sync with the candidates its earlier pages would have booked: `MAX_PENDING + 1` of them, so the
/// next page crosses the cap. Building those changes for real takes minutes in a debug build.
fn fill_open_sync_past_the_cap(device: &mut Device) {
    device.state.pending = (1..=MAX_PENDING as i64 + 1)
        .map(|seq| Candidate {
            seq,
            author: ACCOUNT.to_string(),
            kind: ChangeKind::Change,
            record: RecordState {
                record_type: "note".to_string(),
                id: "earlier-page".to_string(),
                fields: BTreeMap::new(),
            },
            blind: String::new(),
            cause: None,
            head_n: None,
        })
        .collect();
}

#[test]
fn an_aborted_sync_removes_the_quarantined_change_it_booked() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    // The owner's change carries a clock two days ahead, so a device that pulls it quarantines it.
    run_at(
        &mut first,
        Input::Edit {
            record_type: "note".to_string(),
            id: "n0000".to_string(),
            field: "a".to_string(),
            value: json!("ahead"),
        },
        NOW_MS + 2 * DAY_MS,
    );
    first.push_all(&mut relay);

    // Without the cap, the same page quarantines the change.
    let mut control = join_device(&relay, SEED + 20);
    control.sync(&relay);
    assert_eq!(control.state.quarantined, vec![1]);

    let mut second = join_device(&relay, SEED + 10);
    fill_open_sync_past_the_cap(&mut second);
    let outputs = second.run(Input::Pull {
        response: relay.pull(0, WIRE_LIMITS.pull_page),
    });
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);
    assert!(
        second.state.quarantined.is_empty() && second.state.quarantined_changes.is_empty(),
        "the quarantined change the aborted sync booked is removed"
    );
    assert_eq!(second.state.highest_seq, 0, "the cursor goes back");
}

#[test]
fn an_aborted_sync_removes_the_waiting_change_it_booked() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);

    // A device that joined without the envelopes holds no epoch keys, so the owner's change waits for its envelope.
    let mut control = join_without_envelopes(&relay, SEED + 20);
    control.sync(&relay);
    assert_eq!(control.state.waiting.len(), 1);

    let mut second = join_without_envelopes(&relay, SEED + 10);
    fill_open_sync_past_the_cap(&mut second);
    let outputs = second.run(Input::Pull {
        response: relay.pull(0, WIRE_LIMITS.pull_page),
    });
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);
    assert!(
        second.state.waiting.is_empty(),
        "the waiting change the aborted sync booked is removed"
    );
    assert_eq!(second.state.highest_seq, 0, "the cursor goes back");
}

#[test]
fn a_no_op_applied_by_a_sync_that_aborts_leaves_the_point_where_the_sync_found_it() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    let point = second.state.point;
    let cursor = second.state.highest_seq;

    // The device edits its record and pushes it. The next pull brings that change back. It is a no-op on the device, so it
    // is applied as it arrives and moves the point to its seq, and then the page crosses the cap and the sync aborts.
    edit(&mut second, "n0000", "b", json!("second"));
    second.push_all(&mut relay);
    fill_open_sync_past_the_cap(&mut second);

    let outputs = second.run(Input::Pull {
        response: relay.pull(cursor, WIRE_LIMITS.pull_page),
    });
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);
    assert_eq!(
        second.state.point, point,
        "the aborted sync puts the point back"
    );
    assert_eq!(second.state.highest_seq, cursor, "the cursor goes back");
}

#[test]
fn an_approve_inside_an_open_sync_keeps_its_point_when_the_sync_aborts() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    second.sync(&relay);
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    first.push_all(&mut relay);
    // The five changes are held by the settled page, and the device's cursor moves to the last of them.
    assert_eq!(count(&second.sync(&relay), VerdictKind::Held), 5);
    let held_top = second.state.highest_seq;

    // Three more changes follow, and the device's next page holds one of them: the sync is open (`more: true`), and
    // its cursor began at the held changes' top seq.
    for n in 5..8 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("later"));
    }
    first.push_all(&mut relay);
    let began = second.state.highest_seq;
    second.run(Input::Pull {
        response: relay.pull(began, 1),
    });
    assert_eq!(second.state.sync_from, Some(began), "the sync is open");

    // The person approves the held changes inside the open sync. Their seqs are at or below where the sync began, so the
    // point moves to the approve's seq and the journalled point moves with it.
    let approved = second.run(Input::Approve);
    assert_eq!(count(&approved, VerdictKind::Applied), 5);
    assert_eq!(second.state.point, held_top, "the approve moves the point");
    assert_eq!(
        second.state.sync_point,
        Some(held_top),
        "the journalled point moves with it"
    );

    // The next page crosses the cap, so the sync aborts and puts its point back. The approve's point is kept.
    fill_open_sync_past_the_cap(&mut second);
    let outputs = second.run(Input::Pull {
        response: relay.pull(second.state.highest_seq, 1),
    });
    assert_eq!(problems(&outputs), vec!["pull-too-large".to_string()]);
    assert_eq!(
        second.state.point, held_top,
        "the abort keeps the point the approve moved to"
    );
    assert_eq!(second.state.highest_seq, began, "the cursor goes back");
}

#[test]
fn a_quarantined_restore_from_a_writer_who_does_not_administer_counts_toward_the_hold_at_release() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut device = join_device(&relay, SEED + 10);
    device.sync(&relay);

    // A restore that was quarantined for its clock, still two days ahead when the recheck runs. Its cause was pulled
    // as a restore, but its author is not an owner or admin at the log's head when it is released. As a change of one
    // record it is more than a fifth of the device's one record, so the hold applies to it.
    let ahead = NOW_MS + 2 * DAY_MS;
    let mut restored = device
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the device holds the record");
    restored.fields.insert(
        "a".to_string(),
        (from_serde(&json!("restored")), clock_at(NOW_MS)),
    );
    let blind = to_hex(&blind_of(&device, "n0000"));
    let quarantined = |seq: i64, author: &str| Candidate {
        seq,
        author: author.to_string(),
        kind: ChangeKind::Change,
        record: restored.clone(),
        blind: blind.clone(),
        cause: Some(Cause::Restore),
        head_n: None,
    };
    // The author is a writer at the log's head: it may write but does not administer, so its restore is not exempt.
    // Rule 1 refuses an author who writes nothing, so this author is a member with the writer role, not a stranger.
    let mut writer = device
        .state
        .log_state
        .members
        .iter()
        .find(|member| member.account_id == ACCOUNT)
        .cloned()
        .expect("the owner is a member");
    writer.account_id = "acct-writer".to_string();
    writer.role = Role::Writer;
    device.state.log_state.members.push(writer);
    device.state.quarantined.push(9);
    device
        .state
        .quarantined_changes
        .push(quarantined(9, "acct-writer"));
    let released = run_at(&mut device, Input::Recheck, ahead);
    assert_eq!(count(&released, VerdictKind::Held), 1);
    assert_eq!(device.state.held, vec![9]);

    // The owner administers the log, so its restore stays exempt from the hold, as it always was.
    device.state.quarantined.push(10);
    device
        .state
        .quarantined_changes
        .push(quarantined(10, ACCOUNT));
    let released = run_at(&mut device, Input::Recheck, ahead);
    assert_eq!(count(&released, VerdictKind::Applied), 1);
    assert_eq!(device.state.held, vec![9]);
}

#[test]
fn a_quarantined_restore_by_an_account_that_writes_nothing_is_refused_at_release_and_not_held() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    first.run(Input::LocalRecords {
        records: notes(1, "a", "start"),
    });
    first.push_all(&mut relay);
    let mut device = join_device(&relay, SEED + 10);
    device.sync(&relay);

    // The same quarantined restore as above, but its author is not a member of the log, so it writes nothing at the
    // head. Release settles it as a candidate, and rule 1 refuses it for good instead of counting it toward the hold.
    let ahead = NOW_MS + 2 * DAY_MS;
    let mut restored = device
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the device holds the record");
    restored.fields.insert(
        "a".to_string(),
        (from_serde(&json!("restored")), clock_at(NOW_MS)),
    );
    let blind = to_hex(&blind_of(&device, "n0000"));
    device.state.quarantined.push(9);
    device.state.quarantined_changes.push(Candidate {
        seq: 9,
        author: "acct-stranger".to_string(),
        kind: ChangeKind::Change,
        record: restored,
        blind,
        cause: Some(Cause::Restore),
        head_n: None,
    });
    let released = run_at(&mut device, Input::Recheck, ahead);
    assert_eq!(refusals(&released), vec![(Some(9), "not-a-writer".to_string())]);
    assert_eq!(count(&released, VerdictKind::Held), 0);
    assert!(device.state.held.is_empty());
    assert!(device.state.quarantined.is_empty());
    assert!(device.state.quarantined_changes.is_empty());
}
