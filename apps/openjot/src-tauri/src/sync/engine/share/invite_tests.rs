//! Tests of `invite`: who may invite and in which role, the history it defaults to, the link, and the record and body it makes.

use super::History;
use super::create_space::{CreatedSpace, create_space};
use super::invite::{INVITE_LIFETIME_MS, invite};
use super::support::{ANA, BO, NOW, RELAY, env, hold_records, identity, refusal};
use crate::sync::core::bytes::to_hex;
use crate::sync::core::invite_binding::{INVITE_SECRET_BYTES, invite_id_of};
use crate::sync::core::invite_link::parse_invite_link;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_invite::validate_invite_create;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::engine::Env;
use crate::sync::engine::exchange_tests::SeededRandom;
use crate::sync::engine::keyring::Keyring;
use crate::sync::engine::setup::turn_on;

/// A household that `ANA` owns, made from the owner identity with the given seed. Its records are held in its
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

/// The value of one field of an invite record.
fn field<'a>(values: &'a [(String, JsonValue)], name: &str) -> &'a JsonValue {
    &values
        .iter()
        .find(|(key, _)| key == name)
        .expect("the field")
        .1
}

#[test]
fn an_owner_invites_a_writer_with_the_whole_history_by_default() {
    let created = household(1);
    let mut rng = SeededRandom::new(21);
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

    assert_eq!(made.secret.len(), INVITE_SECRET_BYTES);
    let id = to_hex(&invite_id_of(&made.secret).expect("an id"));
    assert_eq!(
        made.invite_id, id,
        "the invite id is the hash of the secret"
    );
    assert_eq!(made.record.id, id);
    assert_eq!(made.record.record_type, "sync.invite");
    let body = validate_invite_create(Some(&from_serde(&made.body)))
        .expect("the registration body is well formed");
    assert_eq!(body.role, InviteRole::Writer);
    assert_eq!(made.body["expires_at"], NOW as i64 + INVITE_LIFETIME_MS);
    assert_eq!(
        field(&made.record.values, "role"),
        &JsonValue::Str("writer".into())
    );
    assert_eq!(
        field(&made.record.values, "history"),
        &JsonValue::Str("all".into())
    );
    assert_eq!(
        made.record.values.len(),
        5,
        "space_id, secret, role, history, expires_at"
    );
}

#[test]
fn the_link_names_the_space_the_genesis_the_inviter_and_the_secret_and_no_default_relay() {
    let created = household(2);
    let mut rng = SeededRandom::new(22);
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
    let link = parse_invite_link(&made.link).expect("the link parses");
    assert_eq!(link.space_id, created.space_id);
    assert_eq!(link.inviter, ANA);
    assert_eq!(*link.secret, made.secret.to_vec());
    assert!(
        link.relay.is_none(),
        "the default relay is not written into a link"
    );
    assert!(made.link.starts_with("https://trajectonomics.com/join#"));
}

#[test]
fn a_link_names_the_inviters_relay_when_it_is_not_the_default() {
    let created = household(3);
    let mut rng = SeededRandom::new(23);
    let made = invite(
        &created.state,
        &created.keyring,
        ANA,
        None,
        None,
        "http://127.0.0.1:8787",
        &mut env(&mut rng),
    )
    .expect("the owner invites");
    let link = parse_invite_link(&made.link).expect("the link parses");
    assert_eq!(link.relay.as_deref(), Some("http://127.0.0.1:8787"));
}

#[test]
fn history_is_all_with_every_epoch_key_and_from_now_without_them() {
    let created = household(4);
    let mut rng = SeededRandom::new(24);
    let full = invite(
        &created.state,
        &created.keyring,
        ANA,
        None,
        None,
        RELAY,
        &mut env(&mut rng),
    )
    .expect("the owner holds every epoch");
    assert_eq!(
        field(&full.record.values, "history"),
        &JsonValue::Str("all".into())
    );

    // A keyring with the identity and no epoch keys: from-now by default, and all is refused.
    let none = Keyring::of_identity(&identity(4));
    let partial = invite(
        &created.state,
        &none,
        ANA,
        None,
        None,
        RELAY,
        &mut env(&mut rng),
    )
    .expect("an invite from now");
    assert_eq!(
        field(&partial.record.values, "history"),
        &JsonValue::Str("from-now".into())
    );
    assert_eq!(
        refusal(invite(
            &created.state,
            &none,
            ANA,
            None,
            Some(History::All),
            RELAY,
            &mut env(&mut rng),
        )),
        "missing-epoch-key"
    );
}

#[test]
fn someone_who_is_not_an_owner_or_admin_cannot_invite() {
    let created = household(5);
    let mut rng = SeededRandom::new(25);
    assert_eq!(
        refusal(invite(
            &created.state,
            &created.keyring,
            BO,
            None,
            None,
            RELAY,
            &mut env(&mut rng),
        )),
        "not-allowed",
        "an account not in the log may not invite"
    );
}

#[test]
fn a_summary_space_invites_readers_only_and_reader_is_its_default() {
    let owner = identity(6);
    let mut rng = SeededRandom::new(26);
    let mut summary = create_space(
        ANA,
        &owner,
        "summary",
        "Mum and Dad",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("a summary space");
    hold_records(&mut summary);
    let by_default = invite(
        &summary.state,
        &summary.keyring,
        ANA,
        None,
        None,
        RELAY,
        &mut env(&mut rng),
    )
    .expect("a reader");
    assert_eq!(
        field(&by_default.record.values, "role"),
        &JsonValue::Str("reader".into())
    );
    assert_eq!(
        refusal(invite(
            &summary.state,
            &summary.keyring,
            ANA,
            Some(InviteRole::Writer),
            None,
            RELAY,
            &mut env(&mut rng),
        )),
        "not-allowed"
    );
    assert_eq!(
        refusal(invite(
            &summary.state,
            &summary.keyring,
            ANA,
            Some(InviteRole::Admin),
            None,
            RELAY,
            &mut env(&mut rng),
        )),
        "not-allowed"
    );
}

#[test]
fn an_invite_whose_expiry_the_clock_cannot_hold_is_refused() {
    let created = household(7);
    let mut rng = SeededRandom::new(27);
    let mut at_the_edge = Env {
        now_ms: u64::MAX,
        random: &mut rng,
    };
    assert_eq!(
        refusal(invite(
            &created.state,
            &created.keyring,
            ANA,
            None,
            None,
            RELAY,
            &mut at_the_edge,
        )),
        "bad-time"
    );
}

#[test]
fn inviting_into_a_space_with_no_space_record_is_space_unknown() {
    // A household whose records the adapter has not written into its state yet.
    let owner = identity(8);
    let mut rng = SeededRandom::new(28);
    let unwritten = create_space(
        ANA,
        &owner,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("a household");
    assert_eq!(
        refusal(invite(
            &unwritten.state,
            &unwritten.keyring,
            ANA,
            None,
            None,
            RELAY,
            &mut env(&mut rng),
        )),
        "space-unknown"
    );

    // The personal space has no `sync.space` record either, so it refuses the same way.
    let personal = turn_on(ANA, "a passphrase of enough length", &mut env(&mut rng))
        .expect("a personal space");
    assert_eq!(
        refusal(invite(
            &personal.state,
            &personal.keyring,
            ANA,
            None,
            None,
            RELAY,
            &mut env(&mut rng),
        )),
        "space-unknown"
    );
}
