//! The re-sign's pure checks (`resign.rs`, section 10.2): the cutoff selection, a leaver's former key,
//! the classification order (known head, pending, signature, epoch key, decryption), sealing a change
//! back to the same plaintext, and the batch split.

use std::collections::BTreeMap;

use super::accept::accept;
use super::admit::admit;
use super::check_requests::{RequestVerdict, check_requests};
use super::create_space::{CreatedSpace, create_space};
use super::entry::draft_entry;
use super::invite::{INVITE_LIFETIME_MS, invite};
use super::join_request::{JoinStart, join_request};
use super::resign::{Round, SealedChange, Verdict, batches, classify, round_of, seal, select};
use super::support::{
    ANA, BO, NOW, RELAY, clock, entry_of, env, envelopes_for, hold_records, identity, public_keys,
};
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::{from_hex, to_hex};
use crate::sync::core::change::{Cause, ChangeFields, sign_change, verify_change};
use crate::sync::core::jcs::{JsonObject, JsonValue, canonicalize};
use crate::sync::core::log_rules::Kind;
use crate::sync::core::merge::RecordState;
use crate::sync::core::record::{DecryptInput, RecordInput, decrypt_record, encrypt_record};
use crate::sync::core::record_plaintext::RecordPlaintext;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::PendingRequest;
use crate::sync::core::wire_limits::WIRE_LIMITS;
use crate::sync::core::wire_pull_response::PulledChange;
use crate::sync::engine::exchange_tests::SeededRandom;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::setup::turn_on;
use crate::sync::engine::state::{Candidate, ChangeKind, EngineState, StateParts, Waiting};

/// A dummy pulled change with the named seq and author (batch and selection tests need no real bytes).
fn dummy(seq: i64, author: &str) -> PulledChange {
    PulledChange {
        seq,
        blind_id: vec![seq as u8; 16],
        epoch: 1,
        author: author.to_string(),
        log_head: vec![0u8; 32],
        ciphertext: vec![0u8; 41],
        signature: vec![0u8; 64],
        cause: None,
    }
}

/// A record's plaintext fields: each name with its `[value, clock]` pair at the fixed clock.
fn fields(pairs: Vec<(&str, JsonValue)>) -> JsonObject {
    pairs
        .into_iter()
        .map(|(name, value)| {
            (
                name.to_string(),
                JsonValue::Array(vec![value, JsonValue::Str(clock())]),
            )
        })
        .collect()
}

/// A change ANA signed over an encrypted record under epoch 1, at `state`'s head: the change a
/// re-sign classifies.
fn ana_change(
    state: &EngineState,
    keyring: &Keyring,
    seq: i64,
    record_type: &str,
    id: &str,
    plain_fields: &JsonObject,
) -> PulledChange {
    let epoch = 1;
    let keys = keyring.epoch(epoch).expect("epoch 1 keys");
    let space = state.space_bytes();
    let head = from_hex(&state.log_state.head).expect("the head is hex");
    let mut rng = SeededRandom::new(700 + seq as u64);
    let encrypted = encrypt_record(
        &RecordInput {
            space_key: &keys.space_key,
            index_key: &keys.index_key,
            space_id: &space,
            epoch,
            record_type,
            id,
            fields: plain_fields,
            device: "00000000000000aa",
        },
        &mut rng,
    )
    .expect("the record encrypts");
    let seed = identity(1).ed25519_seed.to_vec();
    let signature = sign_change(
        &seed,
        &ChangeFields {
            space_id: &space,
            author: ANA,
            epoch,
            log_head: &head,
            blind_id: &encrypted.blind_id,
            ciphertext: &encrypted.ciphertext,
            cause: None,
        },
    )
    .expect("ANA signs");
    PulledChange {
        seq,
        blind_id: encrypted.blind_id,
        epoch,
        author: ANA.to_string(),
        log_head: head,
        ciphertext: encrypted.ciphertext,
        signature,
        cause: None,
    }
}

/// The round a test classifies against: entry `n`, ANA the only target, ANA's key its former key.
fn ana_round(n: i64) -> Round {
    Round {
        n,
        targets: vec![ANA.to_string()],
        former_keys: BTreeMap::from([(ANA.to_string(), identity(1).ed25519_public.clone())]),
    }
}

/// The genesis household ANA made, with its records held: epoch 1, one known head (the genesis head).
fn genesis() -> CreatedSpace {
    let ana = identity(1);
    let mut rng = SeededRandom::new(101);
    let mut created = create_space(
        ANA,
        &ana,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("ANA makes a household");
    hold_records(&mut created);
    created
}

#[test]
fn select_keeps_target_authors_at_or_before_the_cutoff_in_seq_order() {
    let changes = vec![dummy(3, ANA), dummy(1, BO), dummy(2, ANA), dummy(4, BO)];
    let picked = select(&changes, &[ANA.to_string()], 3);
    assert_eq!(
        picked.iter().map(|change| change.seq).collect::<Vec<_>>(),
        vec![2, 3],
        "ANA's changes at or before 3, in seq order"
    );
    let picked = select(&changes, &[ANA.to_string(), BO.to_string()], 3);
    assert_eq!(
        picked.iter().map(|change| change.seq).collect::<Vec<_>>(),
        vec![1, 2, 3],
        "both authors, the one above the cutoff left out"
    );
    assert!(
        select(&changes, &[ANA.to_string()], 0).is_empty(),
        "nothing at or before 0"
    );
}

#[test]
fn classify_readies_a_signed_change_and_a_tombstone_as_it_is() {
    let created = genesis();
    let state = &created.state;
    let round = ana_round(5);

    let plain_fields = fields(vec![("note", JsonValue::Str("hello".to_string()))]);
    let change = ana_change(
        state,
        &created.keyring,
        7,
        "ledger.record",
        "rec-1",
        &plain_fields,
    );
    match classify(state, &created.keyring, &round, &change) {
        Verdict::Ready(plain) => {
            assert_eq!(plain.r#type, "ledger.record");
            assert_eq!(plain.id, "rec-1");
            assert_eq!(
                canonicalize(&plain.to_json()).unwrap(),
                canonicalize(
                    &RecordPlaintext {
                        r#type: "ledger.record".to_string(),
                        id: "rec-1".to_string(),
                        fields: plain_fields.clone(),
                        device: "00000000000000aa".to_string(),
                    }
                    .to_json()
                )
                .unwrap(),
                "the plaintext as it was encrypted"
            );
        }
        other => panic!("expected Ready, got {other:?}"),
    }

    // A tombstone is re-signed as it is (D5): its `deleted` field rides along.
    let tombstone_fields = fields(vec![
        ("note", JsonValue::Str("gone".to_string())),
        ("deleted", JsonValue::Bool(true)),
    ]);
    let tombstone = ana_change(
        state,
        &created.keyring,
        8,
        "ledger.record",
        "rec-2",
        &tombstone_fields,
    );
    assert!(
        matches!(
            classify(state, &created.keyring, &round, &tombstone),
            Verdict::Ready(_)
        ),
        "a tombstone classifies Ready"
    );
}

#[test]
fn classify_marks_an_unknown_or_too_new_head_forged_missing_and_undecryptable_changes_unreadable() {
    let created = genesis();
    let state = created.state.clone();
    let round = ana_round(5);
    let plain_fields = fields(vec![("note", JsonValue::Str("hello".to_string()))]);
    let good = ana_change(
        &state,
        &created.keyring,
        7,
        "ledger.record",
        "rec-1",
        &plain_fields,
    );

    // A head this device does not know.
    let mut unknown_head = good.clone();
    unknown_head.log_head = vec![9u8; 32];
    assert_eq!(
        classify(&state, &created.keyring, &round, &unknown_head),
        Verdict::Unreadable,
        "an unknown head"
    );

    // A known head at or after entry n: genesis is index 0, so n = 0 refuses it.
    assert_eq!(
        classify(&state, &created.keyring, &ana_round(0), &good),
        Verdict::Unreadable,
        "a head at n"
    );

    // A forged signature: ANA's change re-signed by another seed.
    let mut forged = good.clone();
    let wrong_seed = identity(999).ed25519_seed.to_vec();
    forged.signature = sign_change(
        &wrong_seed,
        &ChangeFields {
            space_id: &state.space_bytes(),
            author: ANA,
            epoch: forged.epoch,
            log_head: &forged.log_head.clone(),
            blind_id: &forged.blind_id.clone(),
            ciphertext: &forged.ciphertext.clone(),
            cause: None,
        },
    )
    .expect("the wrong seed signs");
    assert_eq!(
        classify(&state, &created.keyring, &round, &forged),
        Verdict::Unreadable,
        "a forged signature"
    );

    // An epoch this device holds no keys for, signed correctly for that epoch.
    let space = state.space_bytes();
    let blind = vec![3u8; 16];
    let ciphertext = vec![7u8; 41];
    let signature = sign_change(
        &identity(1).ed25519_seed,
        &ChangeFields {
            space_id: &space,
            author: ANA,
            epoch: 99,
            log_head: &good.log_head,
            blind_id: &blind,
            ciphertext: &ciphertext,
            cause: None,
        },
    )
    .expect("ANA signs for epoch 99");
    let no_key = PulledChange {
        seq: 9,
        blind_id: blind,
        epoch: 99,
        author: ANA.to_string(),
        log_head: good.log_head.clone(),
        ciphertext,
        signature,
        cause: None,
    };
    assert_eq!(
        classify(&state, &created.keyring, &round, &no_key),
        Verdict::Unreadable,
        "a missing epoch key"
    );

    // Undecryptable: the ciphertext changed and the change re-signed over the change.
    let mut broken = good.clone();
    broken.ciphertext[10] ^= 0xff;
    broken.signature = sign_change(
        &identity(1).ed25519_seed,
        &ChangeFields {
            space_id: &space,
            author: ANA,
            epoch: broken.epoch,
            log_head: &broken.log_head.clone(),
            blind_id: &broken.blind_id.clone(),
            ciphertext: &broken.ciphertext.clone(),
            cause: None,
        },
    )
    .expect("ANA signs the broken ciphertext");
    assert_eq!(
        classify(&state, &created.keyring, &round, &broken),
        Verdict::Unreadable,
        "an undecryptable change"
    );
}

#[test]
fn classify_skips_a_change_whose_seq_this_device_holds_pending() {
    let created = genesis();
    let round = ana_round(5);
    let plain_fields = fields(vec![("note", JsonValue::Str("hello".to_string()))]);
    let change = ana_change(
        &created.state,
        &created.keyring,
        7,
        "ledger.record",
        "rec-1",
        &plain_fields,
    );

    let mut held_state = created.state.clone();
    held_state.held.push(7);
    assert_eq!(
        classify(&held_state, &created.keyring, &round, &change),
        Verdict::Skipped,
        "held"
    );

    let mut quarantined_state = created.state.clone();
    quarantined_state.quarantined.push(7);
    assert_eq!(
        classify(&quarantined_state, &created.keyring, &round, &change),
        Verdict::Skipped,
        "quarantined"
    );

    let mut waiting_state = created.state.clone();
    waiting_state.waiting.push(Waiting {
        seq: 7,
        blind: to_hex(&change.blind_id),
        change: None,
    });
    assert_eq!(
        classify(&waiting_state, &created.keyring, &round, &change),
        Verdict::Skipped,
        "waiting"
    );

    let mut pending_state = created.state.clone();
    pending_state.pending.push(Candidate {
        seq: 7,
        author: ANA.to_string(),
        kind: ChangeKind::Change,
        record: RecordState {
            record_type: "ledger.record".to_string(),
            id: "rec-1".to_string(),
            fields: BTreeMap::new(),
        },
        blind: to_hex(&change.blind_id),
        cause: None,
        head_n: None,
    });
    assert_eq!(
        classify(&pending_state, &created.keyring, &round, &change),
        Verdict::Skipped,
        "pending in an open sync"
    );
}

#[test]
fn seal_decrypts_back_to_the_same_plaintext_and_verifies_with_the_entry_as_cause() {
    let created = genesis();
    let state = &created.state;
    let plain_fields = fields(vec![("note", JsonValue::Str("hello".to_string()))]);
    let change = ana_change(
        state,
        &created.keyring,
        7,
        "ledger.record",
        "rec-1",
        &plain_fields,
    );
    let plain = match classify(state, &created.keyring, &ana_round(5), &change) {
        Verdict::Ready(plain) => plain,
        other => panic!("expected Ready, got {other:?}"),
    };

    let mut rng = SeededRandom::new(801);
    let (sealed, unreadable) = seal(
        state,
        &created.keyring,
        &[(change.clone(), plain.clone())],
        5,
        &mut env(&mut rng),
    )
    .expect("the change seals");
    assert_eq!(unreadable, 0, "no blind mismatch");
    assert_eq!(sealed.len(), 1);
    let sealed = &sealed[0];
    assert_eq!(
        sealed.blind,
        to_hex(&change.blind_id),
        "the blind id as scanned"
    );
    assert_eq!(sealed.json["base_seq"], 7, "base_seq is the scanned seq");
    assert_eq!(sealed.json["cause"], 5, "the cause is the entry");
    assert_eq!(sealed.json["epoch"], state.log_state.epoch);

    let ciphertext = from_base64url(sealed.json["ciphertext"].as_str().expect("ciphertext"))
        .expect("base64url ciphertext");
    assert_eq!(sealed.ciphertext_len, ciphertext.len());
    let blind = from_base64url(sealed.json["blind_id"].as_str().expect("blind_id"))
        .expect("base64url blind id");
    let keys = created.keyring.epoch(1).expect("epoch 1 keys");
    let opened = decrypt_record(&DecryptInput {
        space_key: &keys.space_key,
        index_key: &keys.index_key,
        space_id: &state.space_bytes(),
        epoch: 1,
        blind_id: &blind,
        ciphertext: &ciphertext,
    })
    .expect("the sealed change decrypts");
    assert_eq!(
        canonicalize(&opened.to_json()).unwrap(),
        canonicalize(&plain.to_json()).unwrap(),
        "the same canonical plaintext"
    );

    let head = from_base64url(sealed.json["log_head"].as_str().expect("log_head"))
        .expect("base64url head");
    let signature = from_base64url(sealed.json["signature"].as_str().expect("signature"))
        .expect("base64url signature");
    assert!(
        verify_change(
            &identity(1).ed25519_public,
            &signature,
            &ChangeFields {
                space_id: &state.space_bytes(),
                author: ANA,
                epoch: 1,
                log_head: &head,
                blind_id: &blind,
                ciphertext: &ciphertext,
                cause: Some(Cause::Entry(5)),
            },
        )
        .unwrap(),
        "the signature verifies with cause 5"
    );

    // A blind id the re-encryption cannot reproduce counts unreadable and is not sealed.
    let mut moved = change.clone();
    moved.blind_id = vec![8u8; 16];
    let mut rng = SeededRandom::new(802);
    let (sealed, unreadable) = seal(
        state,
        &created.keyring,
        &[(moved, plain.clone())],
        5,
        &mut env(&mut rng),
    )
    .expect("sealing goes on");
    assert!(sealed.is_empty(), "nothing sealed");
    assert_eq!(unreadable, 1, "the moved blind id is unreadable");

    // No keys for the current epoch refuses the seal.
    let bare = Keyring::new(vec![0u8; 32]);
    let mut rng = SeededRandom::new(803);
    assert_eq!(
        seal(state, &bare, &[(change, plain)], 5, &mut env(&mut rng)),
        Err("missing-epoch-key"),
        "no current epoch keys"
    );
}

#[test]
fn batches_split_at_the_count_and_byte_caps() {
    fn fake(len: usize) -> SealedChange {
        SealedChange {
            blind: "ab".repeat(16),
            ciphertext_len: len,
            json: serde_json::Value::Null,
        }
    }

    let many: Vec<SealedChange> = (0..501).map(|_| fake(10)).collect();
    let split = batches(many, WIRE_LIMITS.push_changes, WIRE_LIMITS.push_bytes);
    assert_eq!(
        split.iter().map(Vec::len).collect::<Vec<_>>(),
        vec![500, 1],
        "500 changes a batch"
    );

    let big = vec![fake(2_500_000), fake(2_500_000), fake(10)];
    let split = batches(big, WIRE_LIMITS.push_changes, WIRE_LIMITS.push_bytes);
    assert_eq!(
        split.iter().map(Vec::len).collect::<Vec<_>>(),
        vec![1, 2],
        "the second 2.5 MB change would pass the byte cap"
    );

    assert!(
        batches(Vec::new(), 500, 100).is_empty(),
        "nothing sealed, no batch"
    );
}

/// A state a device holds for a space from its log alone, as a pull would leave it.
fn view(me: &str, space_id: &str, log: Vec<JsonValue>, records: Vec<RecordState>) -> EngineState {
    EngineState::from_parts(StateParts {
        me: me.to_string(),
        space_id: space_id.to_string(),
        log,
        remembered: None,
        records,
        clock: clock(),
        highest_seq: 0,
        first_pull: false,
        bundle: None,
        device_id: Some("00000000000000aa".to_string()),
        ..StateParts::default()
    })
    .expect("a state that replays")
}

#[test]
fn the_round_of_a_rotate_finds_the_leavers_former_key() {
    // ANA's household, BO admitted as a writer with the whole history.
    let ana = identity(1);
    let mut ana_rng = SeededRandom::new(101);
    let mut created = create_space(
        ANA,
        &ana,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut ana_rng),
    )
    .expect("ANA makes a household");
    hold_records(&mut created);
    let mut log = created.state.log.clone();

    let mut personal_rng = SeededRandom::new(102);
    let mut personal = turn_on(
        ANA,
        "a passphrase of enough length",
        &mut env(&mut personal_rng),
    )
    .expect("ANA's personal space")
    .state;

    let current = view(
        ANA,
        &created.space_id,
        log.clone(),
        created.state.records.clone(),
    );
    let mut invite_rng = SeededRandom::new(111);
    let made_invite = invite(
        &current,
        &created.keyring,
        ANA,
        Some(InviteRole::Writer),
        None,
        RELAY,
        &mut env(&mut invite_rng),
    )
    .expect("ANA invites");
    personal.put_record(made_invite.record.to_record_state(&clock()));
    let bo = identity(2);
    let mut bo_join_rng = SeededRandom::new(103);
    let start: JoinStart = join_request(
        &made_invite.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut bo_join_rng),
    )
    .expect("BO asks to join");
    let listing = vec![InviteListing {
        invite_id: made_invite.invite_id.clone(),
        role: InviteRole::Writer,
        expires_at: NOW as i64 + INVITE_LIFETIME_MS,
        created_by: ANA.to_string(),
        request: Some(PendingRequest {
            request: start.request.clone(),
            received_at: NOW as i64,
        }),
    }];
    let ready = check_requests(&personal, &listing, NOW)
        .into_iter()
        .find_map(|verdict| match verdict {
            RequestVerdict::Ready(request) => Some(request),
            _ => None,
        })
        .expect("BO's request is ready");
    let mut admit_rng = SeededRandom::new(112);
    let admission = admit(
        &current,
        &created.keyring,
        ANA,
        &ready,
        &start.safety_code,
        &mut env(&mut admit_rng),
    )
    .expect("ANA admits BO");
    log.push(entry_of(&admission.body));

    let ana_code = safety_code(&ana.x25519_public, &ana.ed25519_public).expect("ANA's code");
    let mut bo_rng = SeededRandom::new(113);
    let bo_accepted = accept(
        &log,
        &envelopes_for(&admission.body, BO),
        &start.join,
        &bo,
        BO,
        &ana_code,
        None,
        &mut env(&mut bo_rng),
    )
    .expect("BO accepts");

    // BO leaves; ANA rotates. The rotate's round targets BO, and BO's former key is the one the
    // state before the leave listed, though the state after it does not.
    let empty_body: JsonObject = vec![];
    let bo_view = view(BO, &created.space_id.clone(), log.clone(), Vec::new());
    let mut leave_rng = SeededRandom::new(201);
    let left = draft_entry(
        &bo_view,
        &bo_accepted.keyring,
        BO,
        Kind::Leave,
        &empty_body,
        &mut env(&mut leave_rng),
    )
    .expect("BO leaves");
    log.push(crate::sync::core::record_plaintext::from_serde(
        &left.body["entry"],
    ));

    let ana_view = view(ANA, &created.space_id.clone(), log.clone(), Vec::new());
    let mut rotate_rng = SeededRandom::new(202);
    let rotated = draft_entry(
        &ana_view,
        &created.keyring,
        ANA,
        Kind::Rotate,
        &empty_body,
        &mut env(&mut rotate_rng),
    )
    .expect("ANA rotates after the leave");
    assert_eq!(
        rotated.targets,
        vec![BO.to_string()],
        "the rotate re-signs the leaver"
    );
    log.push(crate::sync::core::record_plaintext::from_serde(
        &rotated.body["entry"],
    ));

    let final_state = view(ANA, &created.space_id.clone(), log, Vec::new());
    let round = round_of(&final_state, rotated.n).expect("the rotate's round");
    assert_eq!(round.targets, vec![BO.to_string()]);
    assert_eq!(
        round.former_keys.get(BO),
        Some(&bo.ed25519_public),
        "the leaver's former key, from before it left"
    );
    assert_eq!(
        round_of(&final_state, rotated.n + 50),
        Err("entry-missing"),
        "a log with no such entry"
    );
}
