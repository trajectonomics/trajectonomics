//! Tests of the invitee's join request, the inviter's check of it, and the admission that writes the `add`.

use super::History;
use super::admit::admit;
use super::check_requests::{ReadyRequest, RequestVerdict, check_requests};
use super::create_space::{CreatedSpace, create_space};
use super::invite::{INVITE_LIFETIME_MS, Invitation, invite};
use super::join_request::{JoinStart, join_request};
use super::support::{
    ANA, BO, CY, NOW, RELAY, clock, entry_of, env, hold_records, identity, public_keys, refusal,
};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::bytes::FixedRandom;
use crate::sync::core::invite_link::DEFAULT_RELAY;
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_state::member_of;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::{PendingRequest, validate_join_request};
use crate::sync::engine::Env;
use crate::sync::engine::exchange_tests::SeededRandom;
use crate::sync::engine::setup::turn_on;
use crate::sync::engine::state::EngineState;

/// A household `ANA` owns, made from the owner identity with the given seed. Its records are held in its
/// state, as the adapter writes them, so `invite` knows its kind.
fn household(seed: u64) -> CreatedSpace {
    let owner = identity(seed);
    let mut rng = SeededRandom::new(seed + 100);
    let mut created = create_space(
        ANA,
        &owner,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("a household");
    hold_records(&mut created);
    created
}

/// The personal space of `ANA`, whose state holds the `sync.invite` records the inviter keeps.
fn personal_state(seed: u64) -> EngineState {
    let mut rng = SeededRandom::new(seed);
    turn_on(ANA, "a passphrase of enough length", &mut env(&mut rng))
        .expect("a personal space")
        .state
}

/// An invite to the household, with the record put into the personal space.
fn invited(created: &CreatedSpace, personal: &mut EngineState, seed: u64) -> Invitation {
    let mut rng = SeededRandom::new(seed);
    let made = invite(
        &created.state,
        &created.keyring,
        ANA,
        None,
        None,
        RELAY,
        &mut env(&mut rng),
    )
    .expect("the owner invites");
    personal.put_record(made.record.to_record_state(&clock()));
    made
}

/// A listing of one invite with a request, as the relay would list it.
fn listing_of(invite_id: &str, start: &JoinStart) -> Vec<InviteListing> {
    vec![InviteListing {
        invite_id: invite_id.to_string(),
        role: InviteRole::Admin,
        expires_at: NOW as i64 + INVITE_LIFETIME_MS,
        created_by: ANA.to_string(),
        request: Some(PendingRequest {
            request: start.request.clone(),
            received_at: NOW as i64,
        }),
    }]
}

fn ready(verdicts: Vec<RequestVerdict>) -> ReadyRequest {
    match verdicts.into_iter().next() {
        Some(RequestVerdict::Ready(ready)) => ready,
        other => panic!("expected a ready request, got {other:?}"),
    }
}

#[test]
fn a_join_request_is_checked_by_the_inviter_and_names_the_invitee() {
    let created = household(1);
    let mut personal = personal_state(31);
    let made = invited(&created, &mut personal, 32);
    let bo = identity(40);
    let mut bo_rng = SeededRandom::new(41);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut bo_rng),
    )
    .expect("the invitee sends its request");

    validate_join_request(Some(&from_serde(&start.body))).expect("the body is a join request");
    assert_eq!(start.join.space_id, created.space_id);
    assert_eq!(start.join.invite_id, made.invite_id);
    assert_eq!(start.join.inviter, ANA);
    assert_eq!(
        start.safety_code,
        safety_code(&bo.x25519_public, &bo.ed25519_public).unwrap(),
        "the invitee reads out its own safety code"
    );

    let request = ready(check_requests(
        &personal,
        &listing_of(&made.invite_id, &start),
        NOW,
    ));
    assert_eq!(request.name, "Bo");
    assert_eq!(request.account_id, BO);
    assert_eq!(request.role, InviteRole::Writer);
    assert_eq!(request.history, History::All);
    assert_eq!(request.safety_code, start.safety_code);
    assert_eq!(request.space_id, created.space_id);
}

#[test]
fn a_link_to_another_relay_is_refused_and_nothing_is_drawn() {
    let created = household(2);
    let mut personal = personal_state(33);
    let made = invited(&created, &mut personal, 34);
    let bo = identity(42);
    let mut random = FixedRandom::new(&[7u8; 200]);
    assert_eq!(
        refusal(join_request(
            &made.link,
            "http://127.0.0.1:8787",
            BO,
            &public_keys(&bo),
            "Bo",
            &mut Env {
                now_ms: NOW,
                random: &mut random,
            },
        )),
        "relay-mismatch",
        "a device joins only through its own relay"
    );
    assert_eq!(
        random.remaining(),
        200,
        "a refused link draws no random bytes"
    );

    // The other way round: a link that names a relay, opened on the default one.
    let elsewhere = invite(
        &created.state,
        &created.keyring,
        ANA,
        None,
        None,
        "http://127.0.0.1:8787",
        &mut env(&mut SeededRandom::new(35)),
    )
    .expect("an invite to a local relay");
    assert_eq!(
        refusal(join_request(
            &elsewhere.link,
            DEFAULT_RELAY,
            BO,
            &public_keys(&bo),
            "Bo",
            &mut env(&mut SeededRandom::new(36)),
        )),
        "relay-mismatch"
    );
}

#[test]
fn a_link_that_does_not_parse_and_a_name_the_rules_refuse_are_refused_before_any_draw() {
    let bo = identity(43);
    let mut random = FixedRandom::new(&[7u8; 200]);
    assert_eq!(
        refusal(join_request(
            "https://trajectonomics.com/join#s=nope",
            DEFAULT_RELAY,
            BO,
            &public_keys(&bo),
            "Bo",
            &mut Env {
                now_ms: NOW,
                random: &mut random,
            },
        )),
        "link-invalid"
    );
    let created = household(3);
    let mut personal = personal_state(37);
    let made = invited(&created, &mut personal, 38);
    assert_eq!(
        refusal(join_request(
            &made.link,
            RELAY,
            BO,
            &public_keys(&bo),
            &"n".repeat(65),
            &mut Env {
                now_ms: NOW,
                random: &mut random,
            },
        )),
        "bad-name"
    );
    assert_eq!(random.remaining(), 200);
}

#[test]
fn a_request_whose_mac_was_changed_is_cleared_and_one_with_another_card_is_cleared() {
    let created = household(4);
    let mut personal = personal_state(39);
    let made = invited(&created, &mut personal, 40);
    let bo = identity(44);
    let cy = identity(45);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut SeededRandom::new(46)),
    )
    .expect("bo sends");
    let other = join_request(
        &made.link,
        RELAY,
        CY,
        &public_keys(&cy),
        "Cy",
        &mut env(&mut SeededRandom::new(47)),
    )
    .expect("cy sends");

    let mut changed_mac = start.request.clone();
    changed_mac.mac = to_base64url(&[0u8; 32]);
    let verdicts = check_requests(
        &personal,
        &listing_of(
            &made.invite_id,
            &JoinStart {
                request: changed_mac,
                body: start.body.clone(),
                safety_code: start.safety_code.clone(),
                join: start.join.clone(),
            },
        ),
        NOW,
    );
    assert!(
        matches!(verdicts[0], RequestVerdict::Cleared { .. }),
        "{verdicts:?}"
    );

    // Bo's keys and MAC with Cy's card: the MAC is over Bo's binding, the card is bound to Cy's, so the card fails.
    let mut spliced = start.request.clone();
    spliced.card = other.request.card.clone();
    let verdicts = check_requests(
        &personal,
        &listing_of(
            &made.invite_id,
            &JoinStart {
                request: spliced,
                body: start.body.clone(),
                safety_code: start.safety_code.clone(),
                join: start.join.clone(),
            },
        ),
        NOW,
    );
    assert!(
        matches!(verdicts[0], RequestVerdict::Cleared { .. }),
        "{verdicts:?}"
    );
}

#[test]
fn an_invite_with_no_record_is_unknown_and_an_expired_one_is_expired() {
    let created = household(5);
    let mut personal = personal_state(48);
    let made = invited(&created, &mut personal, 49);
    let bo = identity(50);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut SeededRandom::new(51)),
    )
    .expect("bo sends");

    // A device that holds no record for the invite cannot check the request.
    let blank = personal_state(52);
    assert!(matches!(
        check_requests(&blank, &listing_of(&made.invite_id, &start), NOW)[0],
        RequestVerdict::Unknown { .. }
    ));

    // At the expiry instant the record's own expires_at has passed.
    let expired_at = NOW + INVITE_LIFETIME_MS as u64;
    assert!(matches!(
        check_requests(&personal, &listing_of(&made.invite_id, &start), expired_at)[0],
        RequestVerdict::Expired { .. }
    ));
}

#[test]
fn the_role_and_history_come_from_the_record_and_never_from_the_relay() {
    let created = household(6);
    let mut personal = personal_state(53);
    let made = invited(&created, &mut personal, 54);
    let bo = identity(55);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut SeededRandom::new(56)),
    )
    .expect("bo sends");
    // The listing names the admin role; the record grants a writer, and that is what the device admits.
    let request = ready(check_requests(
        &personal,
        &listing_of(&made.invite_id, &start),
        NOW,
    ));
    assert_eq!(request.role, InviteRole::Writer);
    assert_eq!(request.history, History::All);
}

#[test]
fn admission_takes_the_typed_code_ignoring_spaces_and_refuses_any_other() {
    let created = household(7);
    let mut personal = personal_state(57);
    let made = invited(&created, &mut personal, 58);
    let bo = identity(59);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut SeededRandom::new(60)),
    )
    .expect("bo sends");
    let request = ready(check_requests(
        &personal,
        &listing_of(&made.invite_id, &start),
        NOW,
    ));

    // The first digit changed: the same length, and a different number.
    let first = start.safety_code[0..1].to_string();
    let other_digit = if first == "9" { "8" } else { "9" };
    let wrong = format!("{other_digit}{}", &start.safety_code[1..]);
    assert_eq!(
        refusal(admit(
            &created.state,
            &created.keyring,
            ANA,
            &request,
            &wrong,
            &mut env(&mut SeededRandom::new(61)),
        )),
        "code-mismatch"
    );
    let no_spaces: String = start.safety_code.chars().filter(|c| *c != ' ').collect();
    let admitted = admit(
        &created.state,
        &created.keyring,
        ANA,
        &request,
        &no_spaces,
        &mut env(&mut SeededRandom::new(62)),
    );
    assert!(
        admitted.is_ok(),
        "the code with its spaces taken out still matches"
    );
}

#[test]
fn admission_writes_an_add_that_replays_and_a_card_with_the_checked_name() {
    let created = household(8);
    let mut personal = personal_state(63);
    let made = invited(&created, &mut personal, 64);
    let bo = identity(65);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut SeededRandom::new(66)),
    )
    .expect("bo sends");
    let request = ready(check_requests(
        &personal,
        &listing_of(&made.invite_id, &start),
        NOW,
    ));
    let admission = admit(
        &created.state,
        &created.keyring,
        ANA,
        &request,
        &start.safety_code,
        &mut env(&mut SeededRandom::new(67)),
    )
    .expect("the owner admits bo");

    // The entry extends the log, replays from its genesis, and names bo as a writer that ana vouched for.
    let mut log = created.state.log.clone();
    log.push(entry_of(&admission.body));
    let replayed = replay_log(
        &log,
        &ReplayOptions {
            space_id: created.space_id.clone(),
            remembered: None,
        },
    )
    .expect("the log with the add replays");
    let member = member_of(&replayed, BO).expect("bo is a member");
    assert_eq!(member.role.as_str(), "writer");
    assert_eq!(member.vouched_by, ANA);
    assert_eq!(
        member.public_keys.x25519,
        super::support::public_keys(&bo).x25519
    );

    let envelopes = admission.body["envelopes"].as_array().expect("envelopes");
    assert!(
        envelopes.iter().any(|item| item["recipient"] == BO),
        "bo gets an envelope"
    );
    assert_eq!(admission.card.record_type, "sync.card");
    assert_eq!(admission.card.id, BO);
    assert_eq!(admission.invite_id, made.invite_id);
    let name = admission
        .card
        .values
        .iter()
        .find(|(key, _)| key == "name")
        .map(|(_, value)| value.clone());
    assert_eq!(
        name,
        Some(crate::sync::core::jcs::JsonValue::Str("Bo".into()))
    );
}

#[test]
fn admission_refuses_a_request_for_another_space() {
    let created = household(9);
    let other = household(10);
    let mut personal = personal_state(68);
    let made = invited(&created, &mut personal, 69);
    let bo = identity(70);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut SeededRandom::new(71)),
    )
    .expect("bo sends");
    let request = ready(check_requests(
        &personal,
        &listing_of(&made.invite_id, &start),
        NOW,
    ));
    assert_eq!(
        refusal(admit(
            &other.state,
            &other.keyring,
            ANA,
            &request,
            &start.safety_code,
            &mut env(&mut SeededRandom::new(72)),
        )),
        "space-mismatch"
    );
}
