//! The whole sharing round at engine level, with no relay: A makes a space, invites B, B asks to join, A checks and admits
//! B, B accepts over the log A's admission made, and both sides list the members. The same round runs for a summary space
//! with C as a reader, and an admin's invitations are checked against the rule that only the owner invites an admin.

use super::ShareRecord;
use super::accept::accept;
use super::admit::admit;
use super::check_requests::{ReadyRequest, RequestVerdict, check_requests};
use super::create_space::{CreatedSpace, create_space};
use super::invite::{INVITE_LIFETIME_MS, invite};
use super::join_request::{JoinStart, join_request};
use super::members::{MemberView, members};
use super::support::{
    ANA, BO, CY, NOW, RELAY, clock, entry_of, env, envelopes_for, hold_records, identity,
    public_keys, refusal,
};
use crate::sync::core::bundle::safety_code;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_rules::Role;
use crate::sync::core::merge::RecordState;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::PendingRequest;
use crate::sync::engine::exchange_tests::SeededRandom;
use crate::sync::engine::setup::turn_on;
use crate::sync::engine::state::{EngineState, StateParts};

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

/// A sharing record as a state holds it, at the test clock.
fn as_record(record: &ShareRecord) -> RecordState {
    record.to_record_state(&clock())
}

/// The row a member list holds for one account.
fn row<'a>(rows: &'a [MemberView], account: &str) -> &'a MemberView {
    rows.iter()
        .find(|row| row.account_id == account)
        .expect("the member is listed")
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

/// The state of a personal space for the owner, which holds its `sync.invite` records.
fn personal_state(seed: u64) -> EngineState {
    let mut rng = SeededRandom::new(seed);
    turn_on(ANA, "a passphrase of enough length", &mut env(&mut rng))
        .expect("a personal space")
        .state
}

#[test]
fn a_household_round_admits_a_writer_and_both_sides_list_both_members() {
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

    // A invites B as a writer, with the whole history.
    let made = invite(
        &created.state,
        &created.keyring,
        ANA,
        Some(InviteRole::Writer),
        None,
        RELAY,
        &mut env(&mut ana_rng),
    )
    .expect("A invites B");
    personal.put_record(as_record(&made.record));

    // B asks to join from the link.
    let bo = identity(2);
    let mut bo_rng = SeededRandom::new(103);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut bo_rng),
    )
    .expect("B sends its request");

    // A checks the request against its own record, and admits B with B's code.
    let request = ready_for(check_requests(
        &personal,
        &listing(&made.invite_id, &start),
        NOW,
    ));
    assert_eq!(request.role, InviteRole::Writer);
    let admission = admit(
        &created.state,
        &created.keyring,
        ANA,
        &request,
        &start.safety_code,
        &mut env(&mut ana_rng),
    )
    .expect("A admits B");
    let mut log = created.state.log.clone();
    log.push(entry_of(&admission.body));

    // B accepts with A's code, over the log A's admission made. Its keys are the ones its envelopes open.
    let ana_code = safety_code(&ana.x25519_public, &ana.ed25519_public).expect("A's code");
    let accepted = accept(
        &log,
        &envelopes_for(&admission.body, BO),
        &start.join,
        &bo,
        BO,
        &ana_code,
        None,
        &mut env(&mut bo_rng),
    )
    .expect("B accepts");
    assert_eq!(accepted.role, Role::Writer);
    assert!(accepted.writes);
    assert_eq!(accepted.joined.id, created.space_id);
    let b_keyring = accepted.keyring;
    let mut b_state = accepted.state;

    // Both cards reach B's state as a pull would bring them, so both members have names.
    for record in created
        .records
        .iter()
        .chain(std::iter::once(&admission.card))
    {
        b_state.put_record(as_record(record));
    }
    let b_rows = members(&b_state, BO).expect("B lists the members");
    assert_eq!(b_rows.len(), 2);
    let bo_code = safety_code(&bo.x25519_public, &bo.ed25519_public).expect("B's code");
    assert_eq!(b_rows[0].account_id, ANA, "ordered by account id");
    assert_eq!(row(&b_rows, ANA).role, Role::Owner);
    assert_eq!(row(&b_rows, ANA).name.as_deref(), Some("Ana"));
    assert_eq!(row(&b_rows, ANA).safety_code, ana_code);
    assert!(!row(&b_rows, ANA).you);
    assert_eq!(row(&b_rows, BO).role, Role::Writer);
    assert_eq!(row(&b_rows, BO).name.as_deref(), Some("Bo"));
    assert_eq!(row(&b_rows, BO).safety_code, bo_code);
    assert!(row(&b_rows, BO).you);

    // A's own view, from the log its admission made and the cards it holds.
    let cards: Vec<RecordState> = created
        .records
        .iter()
        .chain(std::iter::once(&admission.card))
        .map(as_record)
        .collect();
    let a_state = view(ANA, &created.space_id, log, cards);
    let a_rows = members(&a_state, ANA).expect("A lists the members");
    assert_eq!(a_rows.len(), 2);
    assert_eq!(row(&a_rows, BO).role, Role::Writer);
    assert_eq!(row(&a_rows, BO).name.as_deref(), Some("Bo"));
    assert!(row(&a_rows, ANA).you);

    // A writer may not invite: B's device refuses.
    assert_eq!(
        refusal(invite(
            &b_state,
            &b_keyring,
            BO,
            None,
            None,
            RELAY,
            &mut env(&mut bo_rng),
        )),
        "not-allowed"
    );
}

#[test]
fn a_summary_round_adds_a_reader_who_cannot_write() {
    let owner = identity(3);
    let mut owner_rng = SeededRandom::new(111);
    let mut summary = create_space(
        ANA,
        &owner,
        "summary",
        "Mum and Dad",
        "Ana",
        None,
        &mut env(&mut owner_rng),
    )
    .expect("A makes a summary space");
    hold_records(&mut summary);
    let mut personal = personal_state(112);

    // A summary space invites a reader by default.
    let made = invite(
        &summary.state,
        &summary.keyring,
        ANA,
        None,
        None,
        RELAY,
        &mut env(&mut owner_rng),
    )
    .expect("A invites a reader");
    personal.put_record(as_record(&made.record));

    let cy = identity(4);
    let mut cy_rng = SeededRandom::new(113);
    let start = join_request(
        &made.link,
        RELAY,
        CY,
        &public_keys(&cy),
        "Cy",
        &mut env(&mut cy_rng),
    )
    .expect("C sends its request");
    let request = ready_for(check_requests(
        &personal,
        &listing(&made.invite_id, &start),
        NOW,
    ));
    assert_eq!(request.role, InviteRole::Reader);
    let admission = admit(
        &summary.state,
        &summary.keyring,
        ANA,
        &request,
        &start.safety_code,
        &mut env(&mut owner_rng),
    )
    .expect("A admits C");
    let mut log = summary.state.log.clone();
    log.push(entry_of(&admission.body));

    let ana_code = safety_code(&owner.x25519_public, &owner.ed25519_public).expect("A's code");
    let accepted = accept(
        &log,
        &envelopes_for(&admission.body, CY),
        &start.join,
        &cy,
        CY,
        &ana_code,
        Some("summary"),
        &mut env(&mut cy_rng),
    )
    .expect("C accepts");
    assert_eq!(accepted.role, Role::Reader);
    assert!(!accepted.writes, "a reader writes nothing");
    assert!(
        accepted
            .joined
            .values
            .contains(&("kind".to_string(), JsonValue::Str("summary".into())))
    );

    let mut c_state = accepted.state;
    for record in summary
        .records
        .iter()
        .chain(std::iter::once(&admission.card))
    {
        c_state.put_record(as_record(record));
    }
    let rows = members(&c_state, CY).expect("C lists the members");
    assert_eq!(row(&rows, ANA).role, Role::Owner);
    assert_eq!(row(&rows, CY).role, Role::Reader);
    assert_eq!(row(&rows, CY).name.as_deref(), Some("Cy"));
    assert!(row(&rows, CY).you);
}

#[test]
fn an_admin_invites_writers_but_only_the_owner_invites_an_admin() {
    let ana = identity(5);
    let mut rng = SeededRandom::new(121);
    let mut created = create_space(
        ANA,
        &ana,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("A makes a household");
    hold_records(&mut created);
    let mut personal = personal_state(122);

    // The owner invites CY as an admin, and CY joins.
    let made = invite(
        &created.state,
        &created.keyring,
        ANA,
        Some(InviteRole::Admin),
        None,
        RELAY,
        &mut env(&mut rng),
    )
    .expect("the owner invites an admin");
    personal.put_record(as_record(&made.record));
    let cy = identity(6);
    let mut cy_rng = SeededRandom::new(123);
    let start = join_request(
        &made.link,
        RELAY,
        CY,
        &public_keys(&cy),
        "Cy",
        &mut env(&mut cy_rng),
    )
    .expect("C sends its request");
    let request = ready_for(check_requests(
        &personal,
        &listing(&made.invite_id, &start),
        NOW,
    ));
    assert_eq!(request.role, InviteRole::Admin);
    let admission = admit(
        &created.state,
        &created.keyring,
        ANA,
        &request,
        &start.safety_code,
        &mut env(&mut rng),
    )
    .expect("the owner admits an admin");
    let mut log = created.state.log.clone();
    log.push(entry_of(&admission.body));
    let ana_code = safety_code(&ana.x25519_public, &ana.ed25519_public).expect("A's code");
    let accepted = accept(
        &log,
        &envelopes_for(&admission.body, CY),
        &start.join,
        &cy,
        CY,
        &ana_code,
        None,
        &mut env(&mut cy_rng),
    )
    .expect("C accepts");
    assert_eq!(accepted.role, Role::Admin);
    assert!(accepted.writes);

    // The admin's device holds the space record a pull brought, so it knows the kind.
    let mut cy_state = accepted.state;
    for record in &created.records {
        cy_state.put_record(as_record(record));
    }

    // The admin invites a writer, and may not invite another admin.
    let writer = invite(
        &cy_state,
        &accepted.keyring,
        CY,
        None,
        None,
        RELAY,
        &mut env(&mut cy_rng),
    )
    .expect("an admin invites a writer");
    assert_eq!(
        writer
            .record
            .values
            .iter()
            .find(|(k, _)| k == "role")
            .unwrap()
            .1,
        JsonValue::Str("writer".into())
    );
    assert_eq!(
        refusal(invite(
            &cy_state,
            &accepted.keyring,
            CY,
            Some(InviteRole::Admin),
            None,
            RELAY,
            &mut env(&mut cy_rng),
        )),
        "not-allowed",
        "only the owner invites an admin"
    );
}
