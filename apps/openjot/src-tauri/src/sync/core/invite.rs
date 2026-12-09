//! The join request an invitee sends, and the check its inviter's device runs on it (ported from
//! `packages/sync-core/src/invite.ts`; ADR 0010, decision 3). The approving device trusts only the secret
//! it holds: the invite id comes from the secret, never from the relay, and the check runs its shape,
//! then its MAC (in constant time), then its card.

use super::base64url::{from_base64url, to_base64url};
use super::bundle::safety_code;
use super::bytes::{Random, from_hex, utf8};
use super::errors::{SyncError, SyncErrorCode};
use super::invite_binding::{
    card_aad, card_key_of, invite_id_of, join_binding, mac_of, mac_verifies,
};
use super::invite_card::name_in_card;
use super::jcs::{JsText, JsonValue, canonicalize, object};
use super::log_entry::hex_text_of_length;
use super::log_state::PublicKeys;
use super::share_name::is_share_name;
use super::suite::seal;
use super::wire_fields::is_account_id;
use super::wire_join::{JoinRequest, validate_join_request};

/// Why a join request is refused by its inviter's device (`checkJoinRequest`'s `problem`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JoinProblem {
    BadShape,
    BadMac,
    BadCard,
}

impl JoinProblem {
    /// The problem's TypeScript spelling, which the vectors record as `problem`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BadShape => "bad-shape",
            Self::BadMac => "bad-mac",
            Self::BadCard => "bad-card",
        }
    }
}

/// The outcome of checking a join request: the verified invitee, or the first thing wrong with it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum JoinCheck {
    Verified {
        account_id: String,
        public_keys: PublicKeys,
        name: String,
        safety_code: String,
    },
    Refused(JoinProblem),
}

/// The join request an invitee sends (ADR 0010, decision 3): the MAC over the binding, and the card with
/// the name sealed under the secret. Its keys are lowercase hex, its space id 32 hex characters, and its
/// name must pass the name rule, or the call is `invalid-input` and draws no random bytes.
pub fn make_join_request(
    secret: &[u8],
    space_id: &str,
    account_id: &str,
    public_keys: &PublicKeys,
    name: &str,
    random: &mut dyn Random,
) -> Result<JoinRequest, SyncError> {
    if hex_text_of_length(JsText::Text(space_id), 16).is_none() {
        return Err(refuse("a space id is 32 lowercase hex characters"));
    }
    if !is_account_id(account_id) {
        return Err(refuse(
            "an account id is a non-empty string the log can hold",
        ));
    }
    if hex_text_of_length(JsText::Text(public_keys.x25519.as_str()), 32).is_none() {
        return Err(refuse("X25519 public key is 32 bytes of lowercase hex"));
    }
    if hex_text_of_length(JsText::Text(public_keys.ed25519.as_str()), 32).is_none() {
        return Err(refuse("Ed25519 public key is 32 bytes of lowercase hex"));
    }
    if !is_share_name(name) {
        return Err(refuse(
            "a name is 1 to 64 code points of NFC text, with no edge space or forbidden character",
        ));
    }
    let invite_id = invite_id_of(secret)?;
    let binding = join_binding(space_id, &invite_id, account_id, public_keys)?;
    let plaintext = canonicalize(&object(vec![
        ("name", JsonValue::Str(name.to_string())),
        ("v", JsonValue::Int(1)),
    ]))?;
    let card_key = card_key_of(secret)?;
    let card = seal(&card_key, &utf8(&plaintext), &card_aad(&binding), random)?;
    let mac = mac_of(secret, &binding)?;
    Ok(JoinRequest {
        account_id: account_id.to_string(),
        public_keys: PublicKeys {
            x25519: public_keys.x25519.clone(),
            ed25519: public_keys.ed25519.clone(),
        },
        mac: to_base64url(&mac),
        card: to_base64url(&card),
    })
}

/// Checks a join request as the inviter's device does (ADR 0010, decision 3), in this order: its shape, its
/// MAC (in constant time), then its card. The invite id comes from the secret, never from the relay. A
/// hostile request, or a malformed secret or space id of the caller's own, is a refusal (`bad-shape`), not an
/// error, as the TypeScript check returns it; an `Err` is an internal failure only.
pub fn check_join_request(
    secret: &[u8],
    space_id: &str,
    request: Option<&JsonValue>,
) -> Result<JoinCheck, SyncError> {
    let Ok(request) = validate_join_request(request) else {
        return Ok(JoinCheck::Refused(JoinProblem::BadShape));
    };
    if !caller_inputs_ok(secret, space_id) {
        return Ok(JoinCheck::Refused(JoinProblem::BadShape));
    }
    let invite_id = invite_id_of(secret)?;
    let binding = join_binding(
        space_id,
        &invite_id,
        &request.account_id,
        &request.public_keys,
    )?;
    let mac = from_base64url(&request.mac).unwrap_or_default();
    if !mac_verifies(secret, &binding, &mac)? {
        return Ok(JoinCheck::Refused(JoinProblem::BadMac));
    }
    let sealed = from_base64url(&request.card).unwrap_or_default();
    let Some(name) = name_in_card(secret, &binding, &sealed) else {
        return Ok(JoinCheck::Refused(JoinProblem::BadCard));
    };
    let x25519 = from_hex(&request.public_keys.x25519)?;
    let ed25519 = from_hex(&request.public_keys.ed25519)?;
    Ok(JoinCheck::Verified {
        safety_code: safety_code(&x25519, &ed25519)?,
        account_id: request.account_id,
        public_keys: request.public_keys,
        name,
    })
}

/// The refusal `invalid-input` with a message (`refuse` in invite.ts).
fn refuse(message: &str) -> SyncError {
    SyncError::new(SyncErrorCode::InvalidInput, message)
}

/// The caller's own inputs: a space id of 32 lowercase hex characters and a 32-byte secret, so a bad one is a
/// problem, not an error (`callerInputsOk`).
fn caller_inputs_ok(secret: &[u8], space_id: &str) -> bool {
    hex_text_of_length(JsText::Text(space_id), 16).is_some() && secret.len() == 32
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::*;

    const SECRET_HEX: &str = "c67097c215087584c26984b0ec99e79a3c177fc01c84b664a29a87e91864e849";
    const SPACE: &str = "d217bfb964594d4ba7ec4c4332e6e8ee";

    fn keys(x: &str, e: &str) -> PublicKeys {
        PublicKeys {
            x25519: x.to_string(),
            ed25519: e.to_string(),
        }
    }

    fn bo() -> PublicKeys {
        keys(
            "28301a687219629ddcf8fbc6003eac3113b26a5b5512f2e9a41954236f376962",
            "c23ba039dfecb7cb615567d4d9d978fd31d38d76601c83e483d3289af775fad3",
        )
    }

    /// A request the invitee `account` makes with its keys and a fixed nonce, under the fixed secret.
    fn request_of(account: &str, keys: &PublicKeys, name: &str) -> JoinRequest {
        let secret = from_hex(SECRET_HEX).unwrap();
        let mut random = FixedRandom::new(&[0x5a; 24]);
        make_join_request(&secret, SPACE, account, keys, name, &mut random).unwrap()
    }

    fn as_json(request: &JoinRequest) -> JsonValue {
        object(vec![
            ("account_id", JsonValue::Str(request.account_id.clone())),
            (
                "public_keys",
                object(vec![
                    ("x25519", JsonValue::Str(request.public_keys.x25519.clone())),
                    (
                        "ed25519",
                        JsonValue::Str(request.public_keys.ed25519.clone()),
                    ),
                ]),
            ),
            ("mac", JsonValue::Str(request.mac.clone())),
            ("card", JsonValue::Str(request.card.clone())),
        ])
    }

    #[test]
    fn a_request_checks_and_names_the_invitee() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let request = request_of("acc-bo", &bo(), "สมชาย");
        match check_join_request(&secret, SPACE, Some(&as_json(&request))).unwrap() {
            JoinCheck::Verified {
                account_id, name, ..
            } => {
                assert_eq!(account_id, "acc-bo");
                assert_eq!(name, "สมชาย");
            }
            other => panic!("expected a verified request, got {other:?}"),
        }
    }

    #[test]
    fn a_card_taken_from_another_request_under_the_same_secret_is_bad_card() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let first = request_of("acc-bo", &bo(), "Bo");
        let other_keys = keys(
            "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
            "ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100",
        );
        let second = request_of("acc-cy", &other_keys, "Cy");
        // The first request's account, keys and MAC, with the second request's card. The MAC is over the
        // first binding, so it verifies; the card is bound to the second binding, so it does not open.
        let spliced = JoinRequest {
            card: second.card.clone(),
            ..first
        };
        assert_eq!(
            check_join_request(&secret, SPACE, Some(&as_json(&spliced))).unwrap(),
            JoinCheck::Refused(JoinProblem::BadCard)
        );
    }

    #[test]
    fn a_changed_key_is_bad_mac() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let mut request = request_of("acc-bo", &bo(), "Bo");
        request.public_keys.ed25519 = "00".repeat(32);
        assert_eq!(
            check_join_request(&secret, SPACE, Some(&as_json(&request))).unwrap(),
            JoinCheck::Refused(JoinProblem::BadMac)
        );
    }

    #[test]
    fn a_malformed_request_is_bad_shape_and_never_a_panic() {
        let secret = from_hex(SECRET_HEX).unwrap();
        assert_eq!(
            check_join_request(&secret, SPACE, None).unwrap(),
            JoinCheck::Refused(JoinProblem::BadShape)
        );
        assert_eq!(
            check_join_request(&secret, SPACE, Some(&JsonValue::Int(3))).unwrap(),
            JoinCheck::Refused(JoinProblem::BadShape)
        );
        let request = as_json(&request_of("acc-bo", &bo(), "Bo"));
        assert_eq!(
            check_join_request(&secret, "D217", Some(&request)).unwrap(),
            JoinCheck::Refused(JoinProblem::BadShape)
        );
        assert_eq!(
            check_join_request(&secret[..31], SPACE, Some(&request)).unwrap(),
            JoinCheck::Refused(JoinProblem::BadShape)
        );
    }

    #[test]
    fn a_name_of_sixty_five_code_points_or_with_a_bidi_override_is_refused_before_any_draw() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let mut random = FixedRandom::new(&[0x5a; 24]);
        let long = "a".repeat(65);
        let error =
            make_join_request(&secret, SPACE, "acc-bo", &bo(), &long, &mut random).unwrap_err();
        assert_eq!(error.code, SyncErrorCode::InvalidInput);
        let bidi = "Ana\u{202E}Bo";
        let error =
            make_join_request(&secret, SPACE, "acc-bo", &bo(), bidi, &mut random).unwrap_err();
        assert_eq!(error.code, SyncErrorCode::InvalidInput);
        assert_eq!(
            random.remaining(),
            24,
            "a refused name draws no random bytes"
        );
    }

    #[test]
    fn a_request_needs_a_space_id_of_32_hex_characters_and_lowercase_keys() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let mut random = FixedRandom::new(&[0x5a; 24]);
        let upper_keys = keys(&bo().x25519.to_uppercase(), &bo().ed25519);
        assert_eq!(
            make_join_request(&secret, SPACE, "acc-bo", &upper_keys, "Bo", &mut random)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert!(make_join_request(&secret, "D217", "acc-bo", &bo(), "Bo", &mut random).is_err());
        assert_eq!(random.remaining(), 24);
    }

    #[test]
    fn a_card_opens_under_the_secret_and_nowhere_else() {
        let secret = from_hex(SECRET_HEX).unwrap();
        let request = request_of("acc-bo", &bo(), "Bo");
        let invite_id = invite_id_of(&secret).unwrap();
        let binding = join_binding(SPACE, &invite_id, "acc-bo", &bo()).unwrap();
        let sealed = from_base64url(&request.card).unwrap();
        assert_eq!(
            name_in_card(&secret, &binding, &sealed),
            Some("Bo".to_string())
        );
        let wrong = [1u8; 32];
        assert_eq!(name_in_card(&wrong, &binding, &sealed), None);
    }
}
