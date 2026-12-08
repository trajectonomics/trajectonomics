//! Password wraps of the account root key (ported from `packages/sync-core/src/password-wrap.ts`;
//! ADR 0003, decisions 3, 5 and 7). The ARK is sealed under a key that Argon2id stretches from the
//! sync password. The AAD is the password label, then the account id and the Argon2id parameters,
//! each length-prefixed (ADR 0003, decision 3).

use zeroize::Zeroizing;

use super::bytes::{Random, concat, draw_bytes, expect_length, length_prefixed, to_hex, utf8};
use super::errors::SyncError;
use super::identity::ARK_BYTES;
use super::jcs::JsonValue;
use super::labels::ARK_PASSWORD;
use super::password::{
    ARGON2_SALT_BYTES, Argon2Params, SUITE_1_ARGON2, argon2_from_json, check_argon2_params,
    check_wrap_params, clamp_argon2_params, derive_argon2_key, encode_argon2_params,
};
use super::suite::seal;
use super::wraps::{PasswordWrap, json_hex, open_wrapped};

/// Wraps the ARK under the sync password, at suite 1's parameters or stricter ones inside the
/// ceilings. Anything else returns `argon2-params` before a key is derived.
pub fn wrap_ark_with_password(
    ark: &[u8],
    password: &str,
    account_id: &str,
    params: Option<Argon2Params>,
    random: &mut dyn Random,
) -> Result<PasswordWrap, SyncError> {
    expect_length("account root key", ark, ARK_BYTES)?;
    let params = params.unwrap_or(SUITE_1_ARGON2);
    check_wrap_params(&params)?;
    wrap_ark_with_password_unchecked(ark, password, account_id, &params, random)
}

/// Wraps the ARK with the parameters it is given, without suite 1's floor or the ceilings. Tests
/// and the vectors use it for small parameters. The package's public entry point does not.
pub(super) fn wrap_ark_with_password_unchecked(
    ark: &[u8],
    password: &str,
    account_id: &str,
    params: &Argon2Params,
    random: &mut dyn Random,
) -> Result<PasswordWrap, SyncError> {
    expect_length("account root key", ark, ARK_BYTES)?;
    let salt = draw_bytes(random, ARGON2_SALT_BYTES)?;
    let key = derive_argon2_key(password, &salt, params)?;
    let sealed = seal(&key, ark, &password_aad(account_id, params)?, random)?;
    Ok(PasswordWrap {
        argon2: *params,
        salt: to_hex(&salt),
        sealed: to_hex(&sealed),
    })
}

/// Opens a password wrap as the relay stores it. Its stored Argon2id parameters are clamped first,
/// as a device does, so the relay cannot make a device run a cheaper or costlier derivation than
/// suite 1 allows. The `argon2` member is read from the JSON, so a missing or malformed one is
/// refused as `argon2-params`.
pub fn unwrap_ark_with_password(
    wrap: &JsonValue,
    password: &str,
    account_id: &str,
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    let params = clamp_argon2_params(&argon2_from_json(wrap.get("argon2"))?)?;
    open_password_wrap(wrap, password, account_id, &params)
}

/// Opens a password wrap with the parameters it is given, without clamping them. A device uses
/// [`unwrap_ark_with_password`]; the vectors use this for a wrap made with small parameters.
pub(super) fn open_password_wrap(
    wrap: &JsonValue,
    password: &str,
    account_id: &str,
    params: &Argon2Params,
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    check_argon2_params(params)?;
    let salt = json_hex(wrap.get("salt"))?;
    let salt = expect_length("password salt", &salt, ARGON2_SALT_BYTES)?;
    let key = derive_argon2_key(password, salt, params)?;
    let aad = password_aad(account_id, params)?;
    open_wrapped(wrap.get("sealed"), &key, &aad)
}

/// The AAD of a password wrap: the password label ‖ u16-prefixed account id ‖ u16-prefixed `m:t:p`.
pub fn password_aad(account_id: &str, params: &Argon2Params) -> Result<Vec<u8>, SyncError> {
    Ok(concat(&[
        &utf8(ARK_PASSWORD),
        &length_prefixed(account_id)?,
        &length_prefixed(&encode_argon2_params(params))?,
    ]))
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::super::errors::SyncErrorCode;
    use super::super::wraps::Wrap;
    use super::*;

    const ARK: [u8; 32] = [0x81; 32];
    const ACCOUNT: &str = "0190f5a0-0000-7000-8000-00000000a11c";
    const PASSWORD: &str = "correct horse battery staple";
    const SMALL: Argon2Params = Argon2Params {
        m: 8192,
        t: 1,
        p: 1,
    };

    fn random() -> FixedRandom {
        FixedRandom::new(&[0x82u8; 40])
    }

    fn json(wrap: &PasswordWrap) -> JsonValue {
        Wrap::Password(wrap.clone()).to_json()
    }

    #[test]
    fn suite_1_parameters_wrap_and_unwrap_with_the_right_password() {
        let wrap = wrap_ark_with_password(&ARK, PASSWORD, ACCOUNT, None, &mut random()).unwrap();
        assert_eq!(wrap.argon2, SUITE_1_ARGON2);
        let stored = json(&wrap);
        assert_eq!(
            *unwrap_ark_with_password(&stored, PASSWORD, ACCOUNT).unwrap(),
            ARK
        );
    }

    #[test]
    fn refuses_a_wrong_password_and_a_different_account_id() {
        let wrap = wrap_ark_with_password_unchecked(&ARK, PASSWORD, ACCOUNT, &SMALL, &mut random())
            .unwrap();
        let stored = json(&wrap);
        assert_eq!(
            unwrap_ark_with_password(&stored, "wrong", ACCOUNT)
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
        let small_clamped = open_password_wrap(&stored, PASSWORD, "other", &SMALL).unwrap_err();
        assert_eq!(small_clamped.code, SyncErrorCode::AuthenticationFailed);
    }

    #[test]
    fn a_device_clamps_the_stored_parameters_so_a_small_test_wrap_does_not_open_through_it() {
        let wrap = wrap_ark_with_password_unchecked(&ARK, PASSWORD, ACCOUNT, &SMALL, &mut random())
            .unwrap();
        assert_eq!(
            unwrap_ark_with_password(&json(&wrap), PASSWORD, ACCOUNT)
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
        assert_eq!(
            *open_password_wrap(&json(&wrap), PASSWORD, ACCOUNT, &SMALL).unwrap(),
            ARK
        );
    }

    #[test]
    fn a_device_refuses_stored_parameters_above_each_ceiling_before_it_derives_a_key() {
        let wrap = wrap_ark_with_password_unchecked(&ARK, PASSWORD, ACCOUNT, &SMALL, &mut random())
            .unwrap();
        let mut stored = json(&wrap);
        let JsonValue::Object(members) = &mut stored else {
            panic!("a wrap is an object")
        };
        for (name, value) in members.iter_mut() {
            if name == "argon2" {
                *value = JsonValue::Object(vec![
                    ("m".to_string(), JsonValue::Int(2_097_152)),
                    ("t".to_string(), JsonValue::Int(3)),
                    ("p".to_string(), JsonValue::Int(1)),
                ]);
            }
        }
        assert_eq!(
            unwrap_ark_with_password(&stored, PASSWORD, ACCOUNT)
                .unwrap_err()
                .code,
            SyncErrorCode::Argon2Params
        );
    }

    #[test]
    fn refuses_a_salt_of_the_wrong_length() {
        let wrap = wrap_ark_with_password_unchecked(&ARK, PASSWORD, ACCOUNT, &SMALL, &mut random())
            .unwrap();
        let mut stored = json(&wrap);
        let JsonValue::Object(members) = &mut stored else {
            panic!("a wrap is an object")
        };
        for (name, value) in members.iter_mut() {
            if name == "salt" {
                *value = JsonValue::Str("00".to_string());
            }
        }
        assert_eq!(
            open_password_wrap(&stored, PASSWORD, ACCOUNT, &SMALL)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn refuses_an_ark_of_the_wrong_length() {
        assert_eq!(
            wrap_ark_with_password(&[0u8; 31], PASSWORD, ACCOUNT, None, &mut random())
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            wrap_ark_with_password_unchecked(&[0u8; 31], PASSWORD, ACCOUNT, &SMALL, &mut random())
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn refuses_to_write_parameters_below_suite_1_or_above_a_ceiling_before_it_derives_a_key() {
        let below = Argon2Params {
            m: 8192,
            t: 1,
            p: 1,
        };
        assert_eq!(
            wrap_ark_with_password(&ARK, PASSWORD, ACCOUNT, Some(below), &mut random())
                .unwrap_err()
                .code,
            SyncErrorCode::Argon2Params
        );
        let above = Argon2Params {
            m: 2_097_152,
            t: 3,
            p: 1,
        };
        assert_eq!(
            wrap_ark_with_password(&ARK, PASSWORD, ACCOUNT, Some(above), &mut random())
                .unwrap_err()
                .code,
            SyncErrorCode::Argon2Params
        );
        let stricter = Argon2Params {
            m: 65536,
            t: 4,
            p: 1,
        };
        assert!(
            wrap_ark_with_password(&ARK, PASSWORD, ACCOUNT, Some(stricter), &mut random()).is_ok()
        );
    }

    #[test]
    fn a_thai_password_typed_in_either_mark_order_wraps_and_opens_the_same_ark() {
        let sara_u_first = "\u{0e01}\u{0e38}\u{0e48}";
        let tone_first = "\u{0e01}\u{0e48}\u{0e38}";
        let wrap =
            wrap_ark_with_password_unchecked(&ARK, sara_u_first, ACCOUNT, &SMALL, &mut random())
                .unwrap();
        assert_eq!(
            *open_password_wrap(&json(&wrap), tone_first, ACCOUNT, &SMALL).unwrap(),
            ARK
        );
    }

    #[test]
    fn a_stored_salt_that_is_not_hex_is_invalid_input() {
        let wrap = JsonValue::Object(vec![(
            "salt".to_string(),
            JsonValue::Str("xyz".to_string()),
        )]);
        assert_eq!(
            open_password_wrap(&wrap, PASSWORD, ACCOUNT, &SMALL)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_password_aad_is_the_label_then_length_prefixed_account_and_parameters() {
        let aad = password_aad("acc", &SMALL).unwrap();
        let mut expected = utf8(ARK_PASSWORD);
        expected.extend_from_slice(&[0, 3]);
        expected.extend_from_slice(b"acc");
        let params = b"8192:1:1";
        expected.extend_from_slice(&[0, params.len() as u8]);
        expected.extend_from_slice(params);
        assert_eq!(aad, expected);
        let too_long = "x".repeat(0x1_0000);
        assert_eq!(
            password_aad(&too_long, &SMALL).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }
}
