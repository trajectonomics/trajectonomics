//! `draft_entry` and `writes_in` (`entry.rs`, `depart.rs`): who a drafted entry makes the writer
//! re-sign for, and which roles may write in a space.

use super::ShareRecord;
use super::accept::accept;
use super::admit::admit;
use super::check_requests::{ReadyRequest, RequestVerdict, check_requests};
use super::create_space::{CreatedSpace, create_space};
use super::depart::writes_in;
use super::entry::{draft_entry, entry_code};
use super::invite::{INVITE_LIFETIME_MS, invite};
use super::join_request::{JoinStart, join_request};
use super::support::{
    ANA, BO, CY, NOW, RELAY, clock, entry_of, env, envelopes_for, hold_records, identity,
    public_keys,
};
use crate::sync::core::bundle::safety_code;
use crate::sync::core::jcs::{JsonObject, JsonValue, object};
use crate::sync::core::log_rules::{Kind, Role};
use crate::sync::core::merge::RecordState;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::PendingRequest;
use crate::sync::engine::Keyring;
use crate::sync::engine::exchange_tests::SeededRandom;
use crate::sync::engine::setup::turn_on;
use crate::sync::engine::state::{EngineState, StateParts};

/// A household's owner (ANA), writer (BO) and reader (CY) as ANA's device holds them: the replayed log,
/// ANA's state over it, and each member's keyring from its accept.
struct Scenario {
    state: EngineState,
    ana_keyring: Keyring,
    bo_keyring: Keyring,
    cy_keyring: Keyring,
    log: Vec<JsonValue>,
}

/// A state a device holds for a space from its log and the records it has, as a pull would leave it.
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

fn as_record(record: &ShareRecord) -> RecordState {
    record.to_record_state(&clock())
}

/// The one ready request a device's check gives, or a panic.
fn ready_for(verdicts: Vec<RequestVerdict>) -> ReadyRequest {
    match verdicts.into_iter().next() {
        Some(RequestVerdict::Ready(request)) => request,
        other => panic!("expected a ready request, got {other:?}"),
    }
}

/// The listing the relay gives for one invite that holds one request.
fn listing(invite_id: &str, start: &JoinStart) -> Vec<InviteListing> {
    vec![InviteListing {
        invite_id: invite_id.to_string(),
        role: InviteRole::Writer,
        expires_at: NOW as i64 + INVITE_LIFETIME_MS,
        created_by: ANA.to_string(),
        request: Some(PendingRequest {
            request: start.request.clone(),
            received_at: NOW as i64,
        }),
    }]
}

fn personal_state(seed: u64) -> EngineState {
    let mut rng = SeededRandom::new(seed);
    turn_on(ANA, "a passphrase of enough length", &mut env(&mut rng))
        .expect("a personal space")
        .state
}

/// Admits one invitee into the household being built and returns its admission and join start.
fn admit_invitee(
    created: &CreatedSpace,
    personal: &mut EngineState,
    rng: &mut SeededRandom,
    seed_rng: &mut SeededRandom,
    role: InviteRole,
    account: &str,
    seed: u64,
    name: &str,
    log: &mut Vec<JsonValue>,
) -> (super::admit::Admission, JoinStart) {
    // The owner's state over the log so far: each admission extends it, so a second admit must not
    // draft its entry over the genesis head again.
    let current = view(
        ANA,
        &created.space_id,
        log.clone(),
        created.state.records.clone(),
    );
    let made = invite(
        &current,
        &created.keyring,
        ANA,
        Some(role),
        None,
        RELAY,
        &mut env(rng),
    )
    .expect("the owner invites");
    personal.put_record(as_record(&made.record));
    let who = identity(seed);
    let start = join_request(
        &made.link,
        RELAY,
        account,
        &public_keys(&who),
        name,
        &mut env(seed_rng),
    )
    .expect("the invitee asks to join");
    let request = ready_for(check_requests(
        personal,
        &listing(&made.invite_id, &start),
        NOW,
    ));
    let admission = admit(
        &current,
        &created.keyring,
        ANA,
        &request,
        &start.safety_code,
        &mut env(rng),
    )
    .expect("the owner admits");
    log.push(entry_of(&admission.body));
    (admission, start)
}

/// The household with BO (writer) and CY (reader) admitted with the whole history, as ANA holds it.
fn scenario() -> Scenario {
    let ana = identity(1);
    let mut ana_rng = SeededRandom::new(101);
    let mut created: CreatedSpace = create_space(
        ANA,
        &ana,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut ana_rng),
    )
    .expect("A makes a household");
    hold_records(&mut created);
    let mut personal = personal_state(102);
    let mut log = created.state.log.clone();

    let (bo_admission, bo_start) = admit_invitee(
        &created,
        &mut personal,
        &mut ana_rng,
        &mut SeededRandom::new(103),
        InviteRole::Writer,
        BO,
        2,
        "Bo",
        &mut log,
    );
    let bo_log = log.clone();
    let (cy_admission, cy_start) = admit_invitee(
        &created,
        &mut personal,
        &mut ana_rng,
        &mut SeededRandom::new(113),
        InviteRole::Reader,
        CY,
        4,
        "Cy",
        &mut log,
    );

    let ana_code = safety_code(&ana.x25519_public, &ana.ed25519_public).expect("A's code");
    let bo = identity(2);
    let mut bo_rng = SeededRandom::new(103);
    let bo_accepted = accept(
        &bo_log,
        &envelopes_for(&bo_admission.body, BO),
        &bo_start.join,
        &bo,
        BO,
        &ana_code,
        None,
        &mut env(&mut bo_rng),
    )
    .expect("B accepts");
    let cy = identity(4);
    let mut cy_rng = SeededRandom::new(113);
    let cy_accepted = accept(
        &log,
        &envelopes_for(&cy_admission.body, CY),
        &cy_start.join,
        &cy,
        CY,
        &ana_code,
        None,
        &mut env(&mut cy_rng),
    )
    .expect("C accepts");

    let mut records: Vec<RecordState> = created.records.iter().map(as_record).collect();
    records.push(as_record(&bo_admission.card));
    records.push(as_record(&cy_admission.card));
    let state = view(ANA, &created.space_id, log.clone(), records);
    Scenario {
        state,
        ana_keyring: created.keyring,
        bo_keyring: bo_accepted.keyring,
        cy_keyring: cy_accepted.keyring,
        log,
    }
}

fn body(pairs: Vec<(&str, JsonValue)>) -> JsonObject {
    match object(pairs) {
        JsonValue::Object(members) => members,
        _ => unreachable!("object() builds an object"),
    }
}

fn account_body(account: &str) -> JsonObject {
    body(vec![("account_id", JsonValue::Str(account.to_string()))])
}

fn role_body(account: &str, role: &str) -> JsonObject {
    body(vec![
        ("account_id", JsonValue::Str(account.to_string())),
        ("role", JsonValue::Str(role.to_string())),
    ])
}

#[test]
fn drafting_a_remove_targets_the_member_it_takes_away() {
    let s = scenario();
    let mut rng = SeededRandom::new(201);
    let drafted = draft_entry(
        &s.state,
        &s.ana_keyring,
        ANA,
        Kind::Remove,
        &account_body(BO),
        &mut env(&mut rng),
    )
    .expect("the owner removes a writer");
    assert_eq!(drafted.targets, vec![BO.to_string()]);
    assert_eq!(drafted.n, s.state.log_state.n + 1);
    assert!(drafted.starts_epoch);
    assert_eq!(drafted.body["entry"]["n"], drafted.n);
}

#[test]
fn drafting_a_demoting_set_role_targets_its_member() {
    let s = scenario();
    let mut rng = SeededRandom::new(202);
    let drafted = draft_entry(
        &s.state,
        &s.ana_keyring,
        ANA,
        Kind::SetRole,
        &role_body(BO, "reader"),
        &mut env(&mut rng),
    )
    .expect("the owner demotes a writer to a reader");
    assert_eq!(drafted.targets, vec![BO.to_string()]);
    assert!(drafted.starts_epoch);
}

#[test]
fn drafting_a_promoting_set_role_targets_nobody() {
    let s = scenario();
    let mut rng = SeededRandom::new(203);
    let drafted = draft_entry(
        &s.state,
        &s.ana_keyring,
        ANA,
        Kind::SetRole,
        &role_body(CY, "writer"),
        &mut env(&mut rng),
    )
    .expect("the owner promotes a reader to a writer");
    assert!(drafted.targets.is_empty());
    assert!(!drafted.starts_epoch);
}

#[test]
fn drafting_a_leave_targets_nobody_but_the_rotate_after_it_targets_the_leaver() {
    let s = scenario();
    let mut rng = SeededRandom::new(204);
    let left = draft_entry(
        &s.state,
        &s.bo_keyring,
        BO,
        Kind::Leave,
        &body(vec![]),
        &mut env(&mut rng),
    )
    .expect("the writer leaves");
    assert!(left.targets.is_empty(), "a leave re-signs nobody");
    assert!(!left.starts_epoch);

    // The log with the leave in it: BO waits for a rotation, so the owner's rotate re-signs BO.
    let mut log = s.log.clone();
    log.push(from_serde(&left.body["entry"]));
    let after = view(ANA, &s.state.space_id.clone(), log, s.state.records.clone());
    assert_eq!(after.log_state.rotation_pending, vec![BO.to_string()]);
    let mut rng = SeededRandom::new(205);
    let rotated = draft_entry(
        &after,
        &s.ana_keyring,
        ANA,
        Kind::Rotate,
        &body(vec![]),
        &mut env(&mut rng),
    )
    .expect("the owner rotates after a leave");
    assert_eq!(rotated.targets, vec![BO.to_string()]);
    assert!(rotated.starts_epoch);
}

#[test]
fn writes_in_follows_the_account_role_at_the_head() {
    let s = scenario();
    let mut as_role = |me: &str, role: Option<Role>| {
        let mut state = s.state.clone();
        state.me = me.to_string();
        if let Some(role) = role
            && let Some(member) = state
                .log_state
                .members
                .iter_mut()
                .find(|member| member.account_id == me)
        {
            member.role = role;
        }
        writes_in(&state)
    };
    assert!(as_role(ANA, None), "the owner writes");
    assert!(as_role(BO, Some(Role::Admin)), "an admin writes");
    assert!(as_role(BO, Some(Role::Writer)), "a writer writes");
    assert!(!as_role(CY, Some(Role::Reader)), "a reader does not write");
    assert!(
        !as_role(CY, Some(Role::Emergency)),
        "an emergency contact does not write"
    );
    assert!(!as_role("acc-nobody", None), "a non-member does not write");
}

#[test]
fn a_refused_draft_maps_forbidden_and_an_unknown_member_to_the_sharing_codes() {
    assert_eq!(entry_code("forbidden"), "not-allowed");
    assert_eq!(entry_code("bad-target"), "member-unknown");
    assert_eq!(entry_code("unknown-author"), "member-unknown");
    assert_eq!(entry_code("missing-epoch-key"), "missing-epoch-key");
    assert_eq!(entry_code("bad-body"), "bad-body");
    let s = scenario();
    let mut rng = SeededRandom::new(206);
    assert_eq!(
        draft_entry(
            &s.state,
            &s.cy_keyring,
            CY,
            Kind::Remove,
            &account_body(BO),
            &mut env(&mut rng),
        )
        .err(),
        Some("not-allowed"),
        "a reader removing a member is forbidden"
    );
    assert_eq!(
        draft_entry(
            &s.state,
            &s.ana_keyring,
            ANA,
            Kind::Remove,
            &account_body("acc-nobody"),
            &mut env(&mut rng),
        )
        .err(),
        Some("member-unknown"),
        "removing a non-member names no member"
    );
}
