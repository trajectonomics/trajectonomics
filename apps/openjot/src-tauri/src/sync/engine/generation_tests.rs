//! A relay restored from a backup, and the device comparison (root ADR 0002, decision 11; root ADR 0008, decision 6;
//! ADR 0095 §9). The restored relay answers under a new generation: each device pulls from seq 0, the device that
//! wrote a log entry the relay lacks appends it again with the envelope it kept, every record the relay lacks is
//! pushed again, and nothing is read as deleted. The comparison writes each device's `sync.device` record and
//! counts the devices that agree with it.

use serde_json::{Value, json};
use zeroize::Zeroizing;

use super::convert::to_serde;
use super::exchange_tests::{
    ACCOUNT, Device, SEED, create_account, edit, join_device, notes, problems, snapshot,
    wire_record,
};
use super::hold_tests::note_field;
use super::keyring::EpochKeys;
use super::test_relay::TestRelay;
use super::{Input, Output, Request, setup};
use crate::sync::core::base64url::{from_base64url, to_base64url};
use crate::sync::core::bytes::{Random, to_hex};
use crate::sync::core::envelope::{key_commit, seal_envelope};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_entry::{UnsignedEntry, sign_entry};
use crate::sync::core::log_envelopes::{Envelope, envelopes_hash};
use crate::sync::core::log_rules::Kind;
use crate::sync::core::suite::KEY_BYTES;

/// The generation a restored relay answers under: a new one, as a restore writes it.
const RESTORED: &str = "0000000000000000000000000000000b";

/// The device learns the generation its relay answers under, from the first response it gets.
pub(super) fn learn(device: &mut Device, relay: &TestRelay) {
    let outputs = device.run(Input::Generation {
        generation: Some(relay.generation()),
    });
    assert!(
        outputs.is_empty(),
        "a generation the device has not seen is only recorded"
    );
}

/// The matched count of a comparison that ran.
fn matched(outputs: &[Output]) -> Option<usize> {
    outputs.iter().find_map(|output| match output {
        Output::Compared { matched, .. } => *matched,
        _ => None,
    })
}

/// The reason a comparison could not run.
fn skipped(outputs: &[Output]) -> Option<String> {
    outputs.iter().find_map(|output| match output {
        Output::Compared { skipped, .. } => skipped.clone(),
        _ => None,
    })
}

/// True when the outputs ask for a push.
fn asks_for_push(outputs: &[Output]) -> bool {
    outputs.iter().any(|output| {
        matches!(
            output,
            Output::Request {
                request: Request::PushReady
            }
        )
    })
}

/// The owner's device starts epoch 2. It writes a `rotate` entry at the log's head that seals the new epoch's keys
/// to the account, appends the entry to the relay, adopts it, and keeps the keys and the envelope it wrote the entry
/// with, as the device that writes an entry does.
pub(super) fn rotate(relay: &mut TestRelay, device: &mut Device) -> Envelope {
    let space = device.state.space_bytes();
    let (x25519, _) = device
        .keys
        .identity_public()
        .expect("the owner holds its identity");
    let x25519 = x25519.to_vec();
    let seed = device
        .keys
        .signing_seed()
        .expect("the owner signs")
        .to_vec();
    let space_key = Zeroizing::new(device.random.bytes(KEY_BYTES));
    let index_key = Zeroizing::new(device.random.bytes(KEY_BYTES));
    let commit = key_commit(&space, 2, &space_key, &index_key).expect("the commitment");
    let sealed = seal_envelope(
        &x25519,
        ACCOUNT,
        &space,
        2,
        &space_key,
        &index_key,
        &mut device.random,
    )
    .expect("the envelope seals");
    let envelope = Envelope {
        recipient: ACCOUNT.to_string(),
        epoch: 2,
        sealed,
    };
    let entry = sign_entry(
        UnsignedEntry {
            space_id: to_hex(&space),
            n: device.state.log_state.n + 1,
            prev_hash: device.state.log_state.head.clone(),
            author: ACCOUNT.to_string(),
            kind: Kind::Rotate,
            body: Vec::new(),
            epoch: 2,
            key_commit: Some(to_hex(&commit)),
            envelopes_hash: Some(to_hex(
                &envelopes_hash(std::slice::from_ref(&envelope)).expect("the envelopes hash"),
            )),
        },
        &seed,
    )
    .expect("the entry signs");
    let envelope_json = json!({
        "recipient": ACCOUNT,
        "epoch": 2,
        "sealed": to_base64url(&envelope.sealed),
    });
    let body = json!({
        "entry": to_serde(&setup::entry_json(&entry)),
        "envelopes": [envelope_json],
    });
    relay.append_log(&body).expect("the relay takes the entry");
    device.run(Input::Log {
        entries: Value::Array(relay.log()),
    });
    device.keys.set_epoch(
        2,
        EpochKeys {
            space_key,
            index_key,
        },
    );
    device
        .state
        .written_envelopes
        .insert(entry.n, vec![envelope.clone()]);
    envelope
}

#[test]
fn a_restored_relay_makes_each_device_pull_from_zero_and_push_again_what_it_lacks() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    // The backup the relay is restored from is taken here: it has the twenty records, and not the edits below.
    let backup = relay.clone();
    for n in 0..5 {
        edit(&mut first, &format!("n{n:04}"), "a", json!("first"));
    }
    // A record made after the backup is absent from the restored relay altogether: it must not be read as deleted.
    first.run(Input::LocalRecords {
        records: vec![wire_record("note", "n0020", "a", json!("new"))],
    });
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);

    let mut restored = backup.restored_as(RESTORED);
    let refused = first.run(Input::Generation {
        generation: Some("not-a-generation".to_string()),
    });
    assert_eq!(refused, vec![Output::refused(None, "bad-generation")]);

    // The first device starts again from seq 0, and asks for the log from 0. The log is the relay's own, so nothing
    // needs appending.
    let asked = first.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    assert!(asked.iter().any(|output| matches!(
        output,
        Output::Request {
            request: Request::Pull { cursor: 0 }
        }
    )));
    assert!(asked.iter().any(|output| matches!(
        output,
        Output::Request {
            request: Request::FetchLog
        }
    )));
    let logged = first.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    assert!(problems(&logged).is_empty());
    first.pull_pages(&restored, asked);
    let run = first.push_all(&mut restored);
    assert_eq!(
        run.sizes.iter().sum::<usize>(),
        6,
        "the five edits and the record the relay lacks go out again"
    );

    // The second device does the same. The five edits are on the restored relay by now, so it has nothing to send.
    let asked = second.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    second.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    second.pull_pages(&restored, asked);
    let run = second.push_all(&mut restored);
    assert!(run.sizes.is_empty());

    // Every record survived, none was read as deleted, and both devices hold the same records.
    assert_eq!(first.state.records.len(), 21);
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
    assert_eq!(
        note_field(&second.state, "n0004", "a"),
        Some(json!("first"))
    );
    assert_eq!(
        note_field(&second.state, "n0010", "a"),
        Some(json!("start"))
    );
    assert_eq!(note_field(&second.state, "n0020", "a"), Some(json!("new")));
    assert_eq!(restored.change_count(), 21);
    assert_eq!(first.state.generation.as_deref(), Some(RESTORED));
}

#[test]
fn a_log_entry_the_relay_lacks_is_appended_again_by_the_device_that_wrote_it() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(20, "a", "start"),
    });
    first.push_all(&mut relay);
    // The backup is taken before the owner's device starts epoch 2, so the restored relay lacks that entry.
    let backup = relay.clone();
    rotate(&mut relay, &mut first);
    edit(&mut first, "n0000", "a", json!("after-rotate"));
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);

    let mut restored = backup.restored_as(RESTORED);
    let asked = first.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    let logged = first.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    // The relay has only the genesis entry. The owner's device holds entry 1 with the envelope it wrote it with, so
    // it appends the entry again, and the relay takes it.
    let appends: Vec<(Value, Value)> = logged
        .iter()
        .filter_map(|output| match output {
            Output::Request {
                request: Request::AppendLog { entry, envelopes },
            } => Some((entry.clone(), json!(envelopes))),
            _ => None,
        })
        .collect();
    assert_eq!(appends.len(), 1);
    assert_eq!(appends[0].0["n"], json!(1));
    assert_eq!(appends[0].1.as_array().map(Vec::len), Some(1));
    for (entry, envelopes) in appends {
        restored
            .append_log(&json!({"entry": entry, "envelopes": envelopes}))
            .expect("the relay takes the entry again");
    }
    first.pull_pages(&restored, asked);
    first.push_all(&mut restored);

    // The second device sees the whole log now, so there is nothing to append.
    let asked = second.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    let logged = second.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    assert!(logged.iter().all(|output| !matches!(
        output,
        Output::Request {
            request: Request::AppendLog { .. }
        }
    )));
    second.pull_pages(&restored, asked);
    second.push_all(&mut restored);

    assert_eq!(restored.log().len(), 2);
    assert_eq!(first.state.records.len(), 20);
    assert_eq!(snapshot(&first.state), snapshot(&second.state));
    assert_eq!(
        note_field(&second.state, "n0000", "a"),
        Some(json!("after-rotate"))
    );
}

#[test]
fn two_converged_devices_agree_and_each_counts_the_other() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(10, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    let wrote = first.run(Input::Compare);
    assert!(
        asks_for_push(&wrote),
        "the device record is written and sent"
    );
    assert_eq!(matched(&wrote), Some(0));
    first.push_all(&mut relay);

    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);
    let second_wrote = second.run(Input::Compare);
    assert_eq!(
        matched(&second_wrote),
        Some(1),
        "the first device's record agrees"
    );
    second.push_all(&mut relay);

    first.sync(&relay);
    let again = first.run(Input::Compare);
    assert!(
        !asks_for_push(&again),
        "nothing moved, so nothing is written again"
    );
    assert_eq!(matched(&again), Some(1));
}

#[test]
fn a_corrupted_record_on_one_device_gives_devices_disagree() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(10, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    first.run(Input::Compare);
    first.push_all(&mut relay);
    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);
    second.run(Input::Compare);
    second.push_all(&mut relay);
    first.sync(&relay);
    first.run(Input::Compare);

    // A bug leaves the second device with a different value for one record, under the same clock.
    let mut corrupted = second
        .state
        .record("note", "n0000")
        .cloned()
        .expect("the record is held");
    let clock = corrupted.fields["a"].1.clone();
    corrupted.fields.insert(
        "a".to_string(),
        (JsonValue::Str("corrupt".to_string()), clock),
    );
    second.state.put_record(corrupted);
    second.sync(&relay);
    let outputs = second.run(Input::Compare);
    assert_eq!(problems(&outputs), vec!["devices-disagree".to_string()]);
}

#[test]
fn the_comparison_is_skipped_until_a_pull_follows_the_last_push_and_while_records_are_dirty() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(3, "a", "start"),
    });
    first.push_all(&mut relay);
    assert_eq!(
        skipped(&first.run(Input::Compare)).as_deref(),
        Some("unsettled")
    );
    first.sync(&relay);
    edit(&mut first, "n0000", "a", json!("edited"));
    assert_eq!(
        skipped(&first.run(Input::Compare)).as_deref(),
        Some("dirty")
    );
}

#[test]
fn writing_the_device_record_twice_without_new_changes_does_not_move_the_point() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(3, "a", "start"),
    });
    first.push_all(&mut relay);
    first.sync(&relay);
    let wrote = first.run(Input::Compare);
    assert!(asks_for_push(&wrote));
    first.push_all(&mut relay);
    first.sync(&relay);
    assert_eq!(first.state.point, 3, "the last record's seq is the point");

    // The device record's own push is a `sync.*` change: it comes back without moving the point, so nothing is written.
    let again = first.run(Input::Compare);
    assert!(!asks_for_push(&again));
    assert_eq!(matched(&again), Some(0));
    assert_eq!(first.state.point, 3);
    assert!(first.state.dirty.is_empty());
    let device_id = first.state.device_id.clone().expect("the device has an id");
    let own = first
        .state
        .record("sync.device", &device_id)
        .expect("the device record is written");
    assert_eq!(own.fields["point"].0, JsonValue::Int(3));
}

#[test]
fn a_device_that_joined_later_appends_the_whole_log_after_a_restore() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(5, "a", "start"),
    });
    first.push_all(&mut relay);
    // The owner's device starts epoch 2, so the log has two entries, and the device that joins after that holds the
    // envelope each entry was written with. It never wrote either entry.
    rotate(&mut relay, &mut first);
    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);

    // The relay is restored from a backup that holds no log, and it answers under a new generation. The device that
    // joined later sees the new generation first, so it appends the whole log.
    let mut restored = TestRelay::default();
    second.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    let logged = second.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    let appends: Vec<(Value, Value)> = logged
        .iter()
        .filter_map(|output| match output {
            Output::Request {
                request: Request::AppendLog { entry, envelopes },
            } => Some((entry.clone(), json!(envelopes))),
            _ => None,
        })
        .collect();
    let numbers: Vec<Value> = appends
        .iter()
        .map(|(entry, _)| entry["n"].clone())
        .collect();
    assert_eq!(numbers, vec![json!(0), json!(1)]);
    assert!(
        appends
            .iter()
            .all(|(_, envelopes)| envelopes.as_array().map(Vec::len) == Some(1)),
        "each entry goes with the envelope it was written with"
    );
    // After the appends the device asks for the log back from the length the relay had, and it stays due until a log shows
    // the relay at its head.
    let appended_at = logged
        .iter()
        .rposition(|output| {
            matches!(
                output,
                Output::Request {
                    request: Request::AppendLog { .. }
                }
            )
        })
        .expect("the appends are sent");
    let fetched_at = logged
        .iter()
        .position(|output| {
            matches!(
                output,
                Output::Request {
                    request: Request::FetchLog
                }
            )
        })
        .expect("the device asks for the log back");
    assert!(fetched_at > appended_at, "the fetch follows the appends");
    assert!(
        second.state.log_due,
        "the device stays due until a log shows the relay at its head"
    );

    // The relay takes every entry: the first starts the space, and each later one follows it.
    for (index, (entry, envelopes)) in appends.iter().enumerate() {
        let body = json!({"entry": entry, "envelopes": envelopes});
        let taken = if index == 0 {
            restored.create_space(&body)
        } else {
            restored.append_log(&body)
        };
        taken.expect("the relay takes the entry");
    }
    assert_eq!(restored.log().len(), 2);

    // With the relay at the device's head, nothing is left to append, and the device has finished its append.
    let at_head = second.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    assert!(at_head.iter().all(|output| !matches!(
        output,
        Output::Request {
            request: Request::AppendLog { .. }
        }
    )));
    assert!(!second.state.log_due);
}

#[test]
fn a_restore_appends_nothing_after_the_first_entry_the_device_holds_no_envelope_for() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(5, "a", "start"),
    });
    first.push_all(&mut relay);
    rotate(&mut relay, &mut first);
    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);

    // The device holds the envelopes of both entries. Without the first entry's envelope it can send neither entry: the
    // relay would refuse the second without the first, so the appends stop at the first and send nothing after it.
    assert!(second.state.written_envelopes.contains_key(&0));
    assert!(second.state.written_envelopes.contains_key(&1));
    second.state.written_envelopes.remove(&0);

    let restored = TestRelay::default();
    second.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    let logged = second.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    assert_eq!(problems(&logged), vec!["log-not-appended".to_string()]);
    assert!(logged.iter().all(|output| !matches!(
        output,
        Output::Request {
            request: Request::AppendLog { .. }
        }
    )));
    assert!(
        second.state.log_due,
        "the device stays due until a log shows the relay at its head"
    );
}

#[test]
fn a_forged_envelope_is_not_kept_for_the_entry_whose_hash_it_does_not_match() {
    let mut relay = TestRelay::default();
    let mut first = create_account(&mut relay, SEED);
    learn(&mut first, &relay);
    first.run(Input::LocalRecords {
        records: notes(5, "a", "start"),
    });
    first.push_all(&mut relay);
    rotate(&mut relay, &mut first);
    let mut second = join_device(&relay, SEED + 10);
    learn(&mut second, &relay);
    second.sync(&relay);

    // The envelope the device holds for epoch 2 is forged: one bit of its sealed bytes is flipped, so it no longer hashes to
    // the `envelopes_hash` of the entry it came with. The device keeps only the envelopes it can verify.
    let mut forged = from_base64url(
        second
            .state
            .envelopes
            .get(&2)
            .expect("the device holds epoch 2's envelope"),
    )
    .expect("the envelope is base64url");
    forged[0] ^= 1;
    second.state.envelopes.insert(2, to_base64url(&forged));
    second.state.written_envelopes.clear();
    second.run(Input::Log {
        entries: Value::Array(relay.log()),
    });
    assert!(
        second.state.written_envelopes.contains_key(&0),
        "the genuine envelope of the first entry is kept"
    );
    assert!(
        !second.state.written_envelopes.contains_key(&1),
        "the forged envelope is not kept"
    );

    // After a restore the first entry goes out with its genuine envelope, and the second entry stops the appends, so the
    // forged envelope is never sent.
    let restored = TestRelay::default();
    second.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });
    let logged = second.run(Input::Log {
        entries: Value::Array(restored.log()),
    });
    let numbers: Vec<Value> = logged
        .iter()
        .filter_map(|output| match output {
            Output::Request {
                request: Request::AppendLog { entry, .. },
            } => Some(entry["n"].clone()),
            _ => None,
        })
        .collect();
    assert_eq!(numbers, vec![json!(0)]);
    assert_eq!(problems(&logged), vec!["log-not-appended".to_string()]);
}

/// A new generation drops the push-side state (`generation.rs` `restart`, #1554 item 5b): the seqs the
/// relay holds go, every push mark loses its base seq, the batch in flight is forgotten, and a finished
/// sync no longer counts as clean since the last push. Scenarios have no push steps, so this pins each
/// field the restart drops; removing any one line there fails the matching assert here.
#[test]
fn a_new_generation_drops_the_push_side_state() {
    use super::state::{InFlight, PushMark, RecordKey};

    let mut relay = TestRelay::default();
    let mut device = create_account(&mut relay, SEED);
    learn(&mut device, &relay);
    let key = RecordKey {
        record_type: "note".to_string(),
        id: "n0000".to_string(),
    };
    device.state.seqs.insert("00".repeat(16), 7);
    device.state.push_marks.insert(
        key.clone(),
        PushMark {
            base_seq: Some(7),
            restore: true,
        },
    );
    device.state.in_flight.push(InFlight {
        blind_id: "00".repeat(16),
        key: key.clone(),
        version: 1,
    });
    device.state.clean_since_push = true;

    device.run(Input::Generation {
        generation: Some(RESTORED.to_string()),
    });

    assert!(device.state.seqs.is_empty(), "the relay seqs are cleared");
    assert_eq!(
        device.state.push_marks.len(),
        1,
        "the push mark itself is kept"
    );
    assert!(
        device
            .state
            .push_marks
            .values()
            .all(|mark| mark.base_seq.is_none()),
        "every push mark's base seq is dropped"
    );
    assert!(device.state.in_flight.is_empty(), "the batch in flight is cleared");
    assert!(
        !device.state.clean_since_push,
        "a finished sync no longer counts as clean since the last push"
    );
}
