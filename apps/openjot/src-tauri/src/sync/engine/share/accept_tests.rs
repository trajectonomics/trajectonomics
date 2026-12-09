//! Tests of `accept`: the success, and each refusal the invitee's device makes of a log it does not trust. Every refusal is
//! built from one admitted log, changing only the link's genesis, inviter or space, or the code, kind or envelopes.

use super::ShareResult;
use super::accept::{Accepted, accept};
use super::admit::{Admission, admit};
use super::check_requests::{ReadyRequest, RequestVerdict, check_requests};
use super::create_space::{CreatedSpace, create_space};
use super::invite::{INVITE_LIFETIME_MS, invite};
use super::join_request::{JoinStart, PendingJoin, join_request};
use super::support::{
    ANA, BO, CY, NOW, RELAY, clock, entry_of, env, envelopes_for, identity, public_keys, refusal,
};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bundle::safety_code;
use crate::sync::core::identity::Identity;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::PendingRequest;
use crate::sync::engine::exchange_tests::SeededRandom;
use crate::sync::engine::setup::turn_on;
use crate::sync::engine::state::EngineState;

/// One admitted join: the log after the admission, the envelopes for the invitee, and what the invitee holds.
struct Admitted {
    log: Vec<JsonValue>,
    envelopes: Vec<Envelope>,
    start: JoinStart,
    bo: Identity,
    ana_code: String,
    space_id: String,
}

/// Makes a household, invites `BO`, has `BO` ask to join and admits it, and returns what `BO` needs to accept.
fn admitted(seed: u64) -> Admitted {
    let ana = identity(seed);
    let mut rng = SeededRandom::new(seed + 100);
    let created: CreatedSpace = create_space(
        ANA,
        &ana,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("a household");
    let mut personal: EngineState = {
        let mut rng = SeededRandom::new(seed + 200);
        turn_on(ANA, "a passphrase of enough length", &mut env(&mut rng))
            .expect("a personal space")
            .state
    };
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
    let bo = identity(seed + 300);
    let start = join_request(
        &made.link,
        RELAY,
        BO,
        &public_keys(&bo),
        "Bo",
        &mut env(&mut rng),
    )
    .expect("bo sends its request");
    let listing = vec![InviteListing {
        invite_id: made.invite_id.clone(),
        role: InviteRole::Writer,
        expires_at: NOW as i64 + INVITE_LIFETIME_MS,
        created_by: ANA.to_string(),
        request: Some(PendingRequest {
            request: start.request.clone(),
            received_at: NOW as i64,
        }),
    }];
    let request: ReadyRequest = match check_requests(&personal, &listing, NOW).into_iter().next() {
        Some(RequestVerdict::Ready(request)) => request,
        other => panic!("expected a ready request, got {other:?}"),
    };
    let admission: Admission = admit(
        &created.state,
        &created.keyring,
        ANA,
        &request,
        &start.safety_code,
        &mut env(&mut rng),
    )
    .expect("the owner admits bo");
    let mut log = created.state.log.clone();
    log.push(entry_of(&admission.body));
    Admitted {
        envelopes: envelopes_for(&admission.body, BO),
        log,
        start,
        bo,
        ana_code: safety_code(&ana.x25519_public, &ana.ed25519_public).expect("a code"),
        space_id: created.space_id,
    }
}

/// `BO` accepts the admitted join with the given code, kind and envelopes, over the admitted log.
fn accept_as_bo(
    admitted: &Admitted,
    join: &PendingJoin,
    code: &str,
    kind: Option<&str>,
    envelopes: &[Envelope],
) -> ShareResult<Accepted> {
    let mut rng = SeededRandom::new(900);
    accept(
        &admitted.log,
        envelopes,
        join,
        &admitted.bo,
        BO,
        code,
        kind,
        &mut env(&mut rng),
    )
}

#[test]
fn accept_trusts_the_space_its_inviter_admitted_and_keeps_the_keys_it_opens() {
    let admitted = admitted(1);
    let accepted = accept_as_bo(
        &admitted,
        &admitted.start.join,
        &admitted.ana_code,
        None,
        &admitted.envelopes,
    )
    .expect("the join is accepted");
    assert_eq!(accepted.role, crate::sync::core::log_rules::Role::Writer);
    assert!(accepted.writes);
    assert_eq!(
        accepted.keyring.epochs(),
        vec![1],
        "the epoch-1 keys opened"
    );
    assert_eq!(accepted.state.log.len(), 2, "the genesis and the add");
    assert!(
        accepted.state.first_pull,
        "a joined phone holds nothing back"
    );
    let joined = &accepted.joined;
    assert_eq!(joined.record_type, "sync.joined");
    assert_eq!(joined.id, admitted.space_id);
    assert!(
        joined
            .values
            .contains(&("kind".to_string(), JsonValue::Str("household".into())))
    );
    assert!(
        joined
            .values
            .contains(&("inviter".to_string(), JsonValue::Str(ANA.into())))
    );
    assert!(joined.values.contains(&(
        "genesis".to_string(),
        JsonValue::Str(admitted.start.join.genesis.clone())
    )));
}

#[test]
fn a_log_whose_genesis_is_not_the_one_the_link_named_is_space_untrusted() {
    let admitted = admitted(2);
    let mut join = admitted.start.join.clone();
    join.genesis = to_base64url(&[0u8; 32]);
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &join,
            &admitted.ana_code,
            None,
            &admitted.envelopes
        )),
        "space-untrusted"
    );
}

#[test]
fn an_add_written_by_someone_other_than_the_links_inviter_is_space_untrusted() {
    let admitted = admitted(3);
    let mut join = admitted.start.join.clone();
    join.inviter = CY.to_string();
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &join,
            &admitted.ana_code,
            None,
            &admitted.envelopes
        )),
        "space-untrusted",
        "the add that names bo was written by ana, not by cy"
    );
}

#[test]
fn a_log_of_another_space_or_one_that_does_not_replay_is_space_untrusted() {
    let admitted = admitted(4);
    let mut other = admitted.start.join.clone();
    other.space_id = "00".repeat(16);
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &other,
            &admitted.ana_code,
            None,
            &admitted.envelopes
        )),
        "space-untrusted"
    );

    // A log that does not replay: the same join, over a single entry that is not an entry at all.
    let broken = Admitted {
        log: vec![JsonValue::Int(3)],
        envelopes: Vec::new(),
        start: admitted.start.clone(),
        bo: admitted.bo.clone(),
        ana_code: admitted.ana_code.clone(),
        space_id: admitted.space_id.clone(),
    };
    assert_eq!(
        refusal(accept_as_bo(
            &broken,
            &admitted.start.join,
            &admitted.ana_code,
            None,
            &[]
        )),
        "space-untrusted"
    );
}

#[test]
fn a_code_that_is_not_the_inviters_is_code_mismatch_on_both_sides() {
    let admitted = admitted(5);
    // The invitee's own code is the wrong one to type here: it is the inviter's that the invitee checks.
    let own_code = admitted.start.safety_code.clone();
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &admitted.start.join,
            &own_code,
            None,
            &admitted.envelopes
        )),
        "code-mismatch"
    );
    let first = admitted.ana_code[0..1].to_string();
    let other_digit = if first == "9" { "8" } else { "9" };
    let wrong = format!("{other_digit}{}", &admitted.ana_code[1..]);
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &admitted.start.join,
            &wrong,
            None,
            &admitted.envelopes
        )),
        "code-mismatch"
    );
    // The inviter's code with its spaces taken out still matches.
    let no_spaces: String = admitted.ana_code.chars().filter(|c| *c != ' ').collect();
    assert!(
        accept_as_bo(
            &admitted,
            &admitted.start.join,
            &no_spaces,
            None,
            &admitted.envelopes
        )
        .is_ok()
    );
}

#[test]
fn an_unknown_kind_and_an_envelope_for_another_account_are_refused() {
    let admitted = admitted(6);
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &admitted.start.join,
            &admitted.ana_code,
            Some("club"),
            &admitted.envelopes
        )),
        "bad-kind"
    );
    let for_cy: Vec<Envelope> = admitted
        .envelopes
        .iter()
        .map(|envelope| Envelope {
            recipient: CY.to_string(),
            epoch: envelope.epoch,
            sealed: envelope.sealed.clone(),
        })
        .collect();
    assert_eq!(
        refusal(accept_as_bo(
            &admitted,
            &admitted.start.join,
            &admitted.ana_code,
            None,
            &for_cy
        )),
        "envelope-not-for-account"
    );
}

#[test]
fn a_summary_kind_is_carried_into_the_joined_record() {
    let admitted = admitted(7);
    let accepted = accept_as_bo(
        &admitted,
        &admitted.start.join,
        &admitted.ana_code,
        Some("summary"),
        &admitted.envelopes,
    )
    .expect("accepted");
    assert!(
        accepted
            .joined
            .values
            .contains(&("kind".to_string(), JsonValue::Str("summary".into())))
    );
}

#[test]
fn a_key_that_is_not_the_one_the_log_names_for_the_account_is_space_untrusted() {
    let admitted = admitted(8);
    // Accepted by an identity other than the one the add names: the member's keys do not match this device's.
    let mut rng = SeededRandom::new(901);
    let cy = identity(902);
    let refused = accept(
        &admitted.log,
        &admitted.envelopes,
        &admitted.start.join,
        &cy,
        BO,
        &admitted.ana_code,
        None,
        &mut env(&mut rng),
    );
    assert_eq!(refusal(refused), "space-untrusted");
}
