//! Tests of `create_space`: the records a new space holds, the state and keys it returns, and the refusals that come before
//! any random draw.

use super::create_space::create_space;
use super::support::{ANA, NOW, env, identity, refusal};
use crate::sync::core::base64url::to_base64url;
use crate::sync::core::bytes::FixedRandom;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_entry::entry_hash;
use crate::sync::core::log_shape::entry_shape;
use crate::sync::engine::Env;
use crate::sync::engine::exchange_tests::SeededRandom;

fn text(value: Option<&JsonValue>) -> Option<&str> {
    match value {
        Some(JsonValue::Str(text)) => Some(text.as_str()),
        _ => None,
    }
}

fn member<'a>(record: &'a super::ShareRecord, name: &str) -> Option<&'a JsonValue> {
    record
        .values
        .iter()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value)
}

#[test]
fn a_household_holds_its_name_the_owners_card_and_the_personal_confirmation() {
    let owner = identity(1);
    let mut rng = SeededRandom::new(11);
    let created = create_space(
        ANA,
        &owner,
        "household",
        " Home ",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("a household is created");

    let space = created
        .records
        .iter()
        .find(|r| r.record_type == "sync.space")
        .unwrap();
    assert_eq!(space.id, "space");
    assert_eq!(
        text(member(space, "name")),
        Some("Home"),
        "the name is normalised"
    );
    assert_eq!(text(member(space, "kind")), Some("household"));
    assert!(
        member(space, "summaries").is_none(),
        "a household holds no summaries"
    );

    let card = created
        .records
        .iter()
        .find(|r| r.record_type == "sync.card")
        .unwrap();
    assert_eq!(card.id, ANA);
    assert_eq!(text(member(card, "name")), Some("Ana"));

    // The personal space confirms the space: its id, its genesis hash, its inviter and its kind.
    let joined = &created.joined;
    assert_eq!(joined.record_type, "sync.joined");
    assert_eq!(joined.id, created.space_id);
    assert_eq!(text(member(joined, "inviter")), Some(ANA));
    assert_eq!(text(member(joined, "kind")), Some("household"));
    let genesis = entry_shape(&created.state.log[0]).expect("the genesis entry");
    let genesis_hash = to_base64url(&entry_hash(&genesis).expect("a hash"));
    assert_eq!(text(member(joined, "genesis")), Some(genesis_hash.as_str()));

    // The state is the genesis alone, with no records and first_pull false, and the keyring holds the identity and epoch 1.
    assert_eq!(created.state.log.len(), 1);
    assert!(!created.state.first_pull);
    assert_eq!(created.state.space_id, created.space_id);
    assert!(created.state.bundle.is_none());
    assert_eq!(created.keyring.epochs(), vec![1]);
    assert!(created.keyring.identity_public().is_some());
}

#[test]
fn a_summary_space_holds_the_default_summary_or_the_ones_it_is_given() {
    let owner = identity(2);
    let mut rng = SeededRandom::new(12);
    let default = create_space(
        ANA,
        &owner,
        "summary",
        "Mum and Dad",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .expect("a summary space is created");
    let space = default
        .records
        .iter()
        .find(|r| r.record_type == "sync.space")
        .unwrap();
    assert_eq!(
        member(space, "summaries"),
        Some(&JsonValue::Array(vec![JsonValue::Str(
            "openretire.plan-summary".into()
        )])),
        "the default summary is the net-worth plan"
    );
    assert_eq!(text(member(&default.joined, "kind")), Some("summary"));

    let named = create_space(
        ANA,
        &owner,
        "summary",
        "Adviser",
        "Ana",
        Some(&["openjot.month-summary"]),
        &mut env(&mut rng),
    )
    .expect("a summary space with a named summary is created");
    let space = named
        .records
        .iter()
        .find(|r| r.record_type == "sync.space")
        .unwrap();
    assert_eq!(
        member(space, "summaries"),
        Some(&JsonValue::Array(vec![JsonValue::Str(
            "openjot.month-summary".into()
        )]))
    );
}

#[test]
fn a_household_ignores_summaries_it_is_given_and_a_bad_summary_is_refused() {
    let owner = identity(3);
    let mut rng = SeededRandom::new(13);
    let created = create_space(
        ANA,
        &owner,
        "household",
        "Home",
        "Ana",
        Some(&["openjot.month-summary"]),
        &mut env(&mut rng),
    )
    .expect("a household is created");
    let space = created
        .records
        .iter()
        .find(|r| r.record_type == "sync.space")
        .unwrap();
    assert!(member(space, "summaries").is_none());

    // A summary type the sharing rules do not know is refused as a bad record, after the space is made.
    assert_eq!(
        refusal(create_space(
            ANA,
            &owner,
            "summary",
            "Adviser",
            "Ana",
            Some(&["openjot.not-a-summary"]),
            &mut env(&mut rng),
        )),
        "bad-record"
    );
}

#[test]
fn a_kind_or_a_name_the_rules_refuse_draws_no_random_bytes() {
    let owner = identity(4);
    let long = "a".repeat(65);
    let longer_owner = "b".repeat(65);
    let bidi = "Ana\u{202E}";
    let cases: [(&str, &str, &str, &str); 6] = [
        ("club", "Home", "Ana", "bad-kind"),
        ("household", "", "Ana", "bad-name"),
        ("household", "Home", bidi, "bad-name"),
        ("household", "Home", &long, "bad-name"),
        ("household", &longer_owner, "Ana", "bad-name"),
        ("summary", " ", "Ana", "bad-name"),
    ];
    for (kind, name, my_name, code) in cases {
        let mut random = FixedRandom::new(&[9u8; 256]);
        let got = refusal(create_space(
            ANA,
            &owner,
            kind,
            name,
            my_name,
            None,
            &mut Env {
                now_ms: NOW,
                random: &mut random,
            },
        ));
        assert_eq!(got, code, "{kind} / {name:?} / {my_name:?}");
        assert_eq!(random.remaining(), 256, "a refusal draws no random bytes");
    }
}

#[test]
fn the_space_id_is_sixteen_random_bytes_and_each_space_is_new() {
    let owner = identity(5);
    let mut rng = SeededRandom::new(15);
    let first = create_space(
        ANA,
        &owner,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .unwrap();
    let second = create_space(
        ANA,
        &owner,
        "household",
        "Home",
        "Ana",
        None,
        &mut env(&mut rng),
    )
    .unwrap();
    assert_eq!(first.space_id.len(), 32, "16 bytes as lowercase hex");
    assert_ne!(first.space_id, second.space_id);
    assert_eq!(
        first.body["entry"]["space_id"],
        serde_json::Value::String(first.space_id.clone())
    );
}
