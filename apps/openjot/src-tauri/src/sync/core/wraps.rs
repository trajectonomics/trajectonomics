//! The wraps of the account root key (ported from `packages/sync-core/src/wraps.ts`; ADR 0003,
//! decisions 3, 5 and 9). A wrap seals the ARK under a key a person can produce: a sync password
//! (`password_wrap.rs`), a recovery key, or an emergency kit key. Unwrapping takes the wrap as the
//! relay or a vector stores it, as JSON, and checks each member as the TypeScript does, so a wrap
//! that is missing a member is refused, never trusted.

use zeroize::Zeroizing;

use super::bytes::{Random, concat, expect_length, from_lower_hex, length_prefixed, to_hex, utf8};
use super::errors::{SyncError, SyncErrorCode};
use super::identity::ARK_BYTES;
use super::jcs::{JsonValue, object};
use super::labels::{ARK_EMERGENCY, ARK_RECOVERY};
use super::password::Argon2Params;
use super::suite::{KEY_BYTES, hkdf_sha256, open, seal};

/// A password wrap of the ARK. Its Argon2id parameters are stored with it, so a later suite can
/// raise the cost on the next unlock.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PasswordWrap {
    pub argon2: Argon2Params,
    pub salt: String,
    pub sealed: String,
}

/// A recovery-key wrap of the ARK.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RecoveryWrap {
    pub sealed: String,
}

/// An emergency-kit wrap of the ARK, named by its kit id.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EmergencyWrap {
    pub kit_id: String,
    pub sealed: String,
}

/// Any of the three wraps, as the key bundle holds them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Wrap {
    Password(PasswordWrap),
    Recovery(RecoveryWrap),
    Emergency(EmergencyWrap),
}

impl Wrap {
    /// The wrap as the JSON the bundle signs: `kind`, then its members.
    pub fn to_json(&self) -> JsonValue {
        match self {
            Self::Password(wrap) => object(vec![
                ("kind", JsonValue::Str("password".to_string())),
                (
                    "argon2",
                    object(vec![
                        ("m", JsonValue::Int(wrap.argon2.m)),
                        ("t", JsonValue::Int(wrap.argon2.t)),
                        ("p", JsonValue::Int(wrap.argon2.p)),
                    ]),
                ),
                ("salt", JsonValue::Str(wrap.salt.clone())),
                ("sealed", JsonValue::Str(wrap.sealed.clone())),
            ]),
            Self::Recovery(wrap) => object(vec![
                ("kind", JsonValue::Str("recovery".to_string())),
                ("sealed", JsonValue::Str(wrap.sealed.clone())),
            ]),
            Self::Emergency(wrap) => object(vec![
                ("kind", JsonValue::Str("emergency".to_string())),
                ("kitId", JsonValue::Str(wrap.kit_id.clone())),
                ("sealed", JsonValue::Str(wrap.sealed.clone())),
            ]),
        }
    }
}

/// Wraps the ARK under a 32-byte recovery key: KEK = HKDF(recovery key, info = recovery label),
/// with the same label as AAD.
pub fn wrap_ark_with_recovery_key(
    ark: &[u8],
    recovery_key: &[u8],
    random: &mut dyn Random,
) -> Result<RecoveryWrap, SyncError> {
    expect_length("account root key", ark, ARK_BYTES)?;
    expect_length("recovery key", recovery_key, KEY_BYTES)?;
    let sealed = seal(
        &recovery_kek(recovery_key)?,
        ark,
        &utf8(ARK_RECOVERY),
        random,
    )?;
    Ok(RecoveryWrap {
        sealed: to_hex(&sealed),
    })
}

/// Opens a recovery-key wrap as the relay stores it. A wrap with no `sealed` member is
/// `invalid-input`.
pub fn unwrap_ark_with_recovery_key(
    wrap: &JsonValue,
    recovery_key: &[u8],
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    expect_length("recovery key", recovery_key, KEY_BYTES)?;
    open_wrapped(
        wrap.get("sealed"),
        &recovery_kek(recovery_key)?,
        &utf8(ARK_RECOVERY),
    )
}

/// Wraps the ARK under an emergency kit key: KEK = HKDF(kit key, info = emergency label ‖ kit id),
/// and the AAD is the same label and kit id.
pub fn wrap_ark_with_emergency_kit(
    ark: &[u8],
    kit_key: &[u8],
    kit_id: &str,
    random: &mut dyn Random,
) -> Result<EmergencyWrap, SyncError> {
    expect_length("account root key", ark, ARK_BYTES)?;
    expect_length("emergency kit key", kit_key, KEY_BYTES)?;
    let sealed = seal(
        &emergency_kek(kit_key, kit_id)?,
        ark,
        &emergency_aad(kit_id)?,
        random,
    )?;
    Ok(EmergencyWrap {
        kit_id: kit_id.to_string(),
        sealed: to_hex(&sealed),
    })
}

/// Opens an emergency-kit wrap as the relay stores it. A kit id that is not text, or a wrap with
/// no `sealed` member, is `invalid-input`.
pub fn unwrap_ark_with_emergency_kit(
    wrap: &JsonValue,
    kit_key: &[u8],
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    expect_length("emergency kit key", kit_key, KEY_BYTES)?;
    let kit_id = match wrap.get("kitId") {
        Some(JsonValue::Str(kit_id)) => kit_id,
        _ => {
            return Err(SyncError::new(
                SyncErrorCode::InvalidInput,
                "a kit id must be text",
            ));
        }
    };
    open_wrapped(
        wrap.get("sealed"),
        &emergency_kek(kit_key, kit_id)?,
        &emergency_aad(kit_id)?,
    )
}

/// Opens a sealed wrap and checks that it held a 32-byte ARK. `sealed` is the JSON member as the
/// relay sent it, which must be hexadecimal text.
pub fn open_wrapped(
    sealed: Option<&JsonValue>,
    key: &[u8],
    aad: &[u8],
) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    let sealed = json_hex(sealed)?;
    let ark = Zeroizing::new(open(key, &sealed, aad)?);
    if ark.len() != ARK_BYTES {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "a wrap did not hold a 32-byte account root key",
        ));
    }
    Ok(ark)
}

/// A JSON member that must be lowercase hexadecimal text (`fromLowerHex` of a value a relay sent, ADR 0010, decision
/// 4). A missing member or one that is not text is `invalid-input`, and an uppercase digit is `bad-character`.
pub fn json_hex(value: Option<&JsonValue>) -> Result<Vec<u8>, SyncError> {
    match value {
        Some(JsonValue::Str(text)) => from_lower_hex(text),
        _ => Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "expected a hexadecimal string",
        )),
    }
}

pub(crate) fn emergency_aad(kit_id: &str) -> Result<Vec<u8>, SyncError> {
    Ok(concat(&[&utf8(ARK_EMERGENCY), &length_prefixed(kit_id)?]))
}

fn recovery_kek(recovery_key: &[u8]) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    hkdf_sha256(recovery_key, &[], &utf8(ARK_RECOVERY), KEY_BYTES)
}

fn emergency_kek(kit_key: &[u8], kit_id: &str) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    hkdf_sha256(kit_key, &[], &emergency_aad(kit_id)?, KEY_BYTES)
}

#[cfg(test)]
mod tests {
    use super::super::bytes::FixedRandom;
    use super::*;

    const ARK: [u8; 32] = [0x61; 32];
    const RECOVERY: [u8; 32] = [0x62; 32];
    const KIT: [u8; 32] = [0x63; 32];

    #[test]
    fn the_recovery_wrap_opens_with_its_key_and_refuses_another() {
        let mut random = FixedRandom::new(&[0x64u8; 24]);
        let wrap = wrap_ark_with_recovery_key(&ARK, &RECOVERY, &mut random).unwrap();
        let json = Wrap::Recovery(wrap).to_json();
        assert_eq!(
            *unwrap_ark_with_recovery_key(&json, &RECOVERY).unwrap(),
            ARK
        );
        assert_eq!(
            unwrap_ark_with_recovery_key(&json, &[0x65u8; 32])
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn the_recovery_wrap_refuses_a_key_or_an_ark_of_the_wrong_length() {
        let mut random = FixedRandom::new(&[0x64u8; 24]);
        assert_eq!(
            wrap_ark_with_recovery_key(&[0u8; 31], &RECOVERY, &mut random)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            wrap_ark_with_recovery_key(&ARK, &[0u8; 31], &mut random)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        let json = JsonValue::Object(vec![]);
        assert_eq!(
            unwrap_ark_with_recovery_key(&json, &[0u8; 31])
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_emergency_wrap_opens_with_its_kit_key_and_kit_id_and_refuses_another() {
        let mut random = FixedRandom::new(&[0x66u8; 24]);
        let wrap = wrap_ark_with_emergency_kit(&ARK, &KIT, "kit-1", &mut random).unwrap();
        let renamed_wrap = EmergencyWrap {
            kit_id: "kit-2".to_string(),
            sealed: wrap.sealed.clone(),
        };
        let json = Wrap::Emergency(wrap).to_json();
        assert_eq!(*unwrap_ark_with_emergency_kit(&json, &KIT).unwrap(), ARK);
        assert_eq!(
            unwrap_ark_with_emergency_kit(&json, &[0x67u8; 32])
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
        let renamed = Wrap::Emergency(renamed_wrap).to_json();
        assert_eq!(
            unwrap_ark_with_emergency_kit(&renamed, &KIT)
                .unwrap_err()
                .code,
            SyncErrorCode::AuthenticationFailed
        );
    }

    #[test]
    fn the_emergency_wrap_refuses_a_kit_id_that_is_not_text_and_a_missing_seal() {
        let kit_id_is_a_number = JsonValue::Object(vec![
            ("kitId".to_string(), JsonValue::Int(7)),
            ("sealed".to_string(), JsonValue::Str(to_hex(&[0u8; 49]))),
        ]);
        assert_eq!(
            unwrap_ark_with_emergency_kit(&kit_id_is_a_number, &KIT)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        let no_seal =
            JsonValue::Object(vec![("kitId".to_string(), JsonValue::Str("k".to_string()))]);
        assert_eq!(
            unwrap_ark_with_emergency_kit(&no_seal, &KIT)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            unwrap_ark_with_emergency_kit(&no_seal, &[0u8; 31])
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_wrap_holding_something_other_than_a_32_byte_ark_is_refused() {
        // Seal a 16-byte value under the recovery KEK: it authenticates, but is not an ARK.
        let mut random = FixedRandom::new(&[0x64u8; 24]);
        let sealed = seal(
            &recovery_kek(&RECOVERY).unwrap(),
            &[0u8; 16],
            &utf8(ARK_RECOVERY),
            &mut random,
        )
        .unwrap();
        let json = JsonValue::Object(vec![(
            "sealed".to_string(),
            JsonValue::Str(to_hex(&sealed)),
        )]);
        assert_eq!(
            unwrap_ark_with_recovery_key(&json, &RECOVERY)
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn json_hex_reads_lowercase_hex_and_refuses_anything_else() {
        assert_eq!(
            json_hex(Some(&JsonValue::Str("0aff".to_string()))).unwrap(),
            vec![0x0a, 0xff]
        );
        // An uppercase digit is refused as a bad character (ADR 0010, decision 4).
        assert_eq!(
            json_hex(Some(&JsonValue::Str("0aFF".to_string())))
                .unwrap_err()
                .code,
            SyncErrorCode::BadCharacter
        );
        assert_eq!(
            json_hex(None).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            json_hex(Some(&JsonValue::Int(1))).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            json_hex(Some(&JsonValue::Str("0".to_string())))
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn the_password_wrap_json_names_its_kind_and_members() {
        let wrap = Wrap::Password(PasswordWrap {
            argon2: Argon2Params { m: 8, t: 1, p: 1 },
            salt: "00".to_string(),
            sealed: "01".to_string(),
        })
        .to_json();
        assert_eq!(
            wrap.get("kind"),
            Some(&JsonValue::Str("password".to_string()))
        );
        assert_eq!(wrap.get("salt"), Some(&JsonValue::Str("00".to_string())));
        assert!(wrap.get("argon2").is_some());
    }
}
