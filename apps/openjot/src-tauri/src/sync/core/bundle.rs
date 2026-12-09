//! The per-account key bundle (ported from `packages/sync-core/src/bundle.ts`; ADR 0003, decision
//! 5). The relay keeps one bundle per account: the public identity keys, the private ones under the
//! ARK, the wraps, and a version. The bundle is signed by the identity signing key, so a device
//! that trusts that key can tell a genuine bundle from one the relay made up.
//!
//! The verifier works on the JSON the relay sent, not on a typed value, because that input is
//! untrusted: every check it makes returns `false` rather than failing, except the one caller error
//! (a trusted key of the wrong length).

use super::bytes::{concat, expect_length, from_lower_hex, to_hex, utf8};
use super::ed25519::{sign, verify};
use super::errors::SyncError;
use super::jcs::{JsonObject, JsonValue, canonicalize, object};
use super::labels::BUNDLE;
use super::suite::{ED25519_PUBLIC_BYTES, SUITE_1, X25519_BYTES, sha256};
use super::wraps::Wrap;

/// The key bundle a device writes. Its binary fields are lowercase hex, so the signed form is JCS
/// over JSON values.
#[derive(Clone, Debug, PartialEq)]
pub struct KeyBundle {
    pub version: i64,
    pub account_id: String,
    /// The X25519 public key, lowercase hex.
    pub x25519_public: String,
    /// The Ed25519 public key, lowercase hex.
    pub ed25519_public: String,
    pub encrypted_identity: String,
    pub wraps: Vec<Wrap>,
    /// The old identity keys sealed under this bundle's new ARK, present only while a forced rotation
    /// is in progress (ADR 0012, decision 5). Signed only when present.
    pub previous_encrypted_identity: Option<String>,
}

/// What a device already knows when it reads a bundle from the relay.
#[derive(Clone, Copy, Debug)]
pub struct BundleExpectation<'a> {
    /// The Ed25519 public key the device trusts for this account. The bundle's own key is never
    /// trusted.
    pub trusted_signing_key: &'a [u8],
    pub account_id: &'a str,
    /// The highest version the device has seen. An older bundle is refused.
    pub last_seen_version: i64,
}

/// The signed members of a bundle, in the order JCS sorts them. `signature` is not among them.
fn body_members(bundle: &KeyBundle) -> JsonObject {
    let mut members = vec![
        ("version".to_string(), JsonValue::Int(bundle.version)),
        ("suite".to_string(), JsonValue::Int(i64::from(SUITE_1))),
        (
            "accountId".to_string(),
            JsonValue::Str(bundle.account_id.clone()),
        ),
        (
            "publicKeys".to_string(),
            object(vec![
                ("x25519", JsonValue::Str(bundle.x25519_public.clone())),
                ("ed25519", JsonValue::Str(bundle.ed25519_public.clone())),
            ]),
        ),
        (
            "encryptedIdentity".to_string(),
            JsonValue::Str(bundle.encrypted_identity.clone()),
        ),
        (
            "wraps".to_string(),
            JsonValue::Array(bundle.wraps.iter().map(Wrap::to_json).collect()),
        ),
    ];
    if let Some(previous) = &bundle.previous_encrypted_identity {
        members.push((
            "previousEncryptedIdentity".to_string(),
            JsonValue::Str(previous.clone()),
        ));
    }
    members
}

/// True for a non-empty lowercase hex string, which is how a `previousEncryptedIdentity` must be spelled
/// (ADR 0012, decision 5).
fn is_lower_hex(value: &JsonValue) -> bool {
    match value {
        JsonValue::Str(text) => !text.is_empty() && from_lower_hex(text).is_ok(),
        _ => false,
    }
}

/// The bytes a bundle signature covers: the bundle label, then the JCS of the signed members.
pub fn bundle_message(bundle: &KeyBundle) -> Result<Vec<u8>, SyncError> {
    let canonical = canonicalize(&JsonValue::Object(body_members(bundle)))?;
    Ok(concat(&[&utf8(BUNDLE), canonical.as_bytes()]))
}

/// Signs a bundle with the identity signing key and returns it as JSON, with its hex signature.
/// A signature over a re-signed bundle with a new version verifies, because the version is signed.
pub fn sign_key_bundle(bundle: &KeyBundle, ed25519_seed: &[u8]) -> Result<JsonValue, SyncError> {
    let message = bundle_message(bundle)?;
    let signature = sign(ed25519_seed, &message)?;
    let mut members = body_members(bundle);
    members.push(("signature".to_string(), JsonValue::Str(to_hex(&signature))));
    Ok(JsonValue::Object(members))
}

/// True only when all of these hold: the signature verifies under `trusted_signing_key`; the
/// bundle names that key as its Ed25519 public key; the account id and suite match; the version
/// is an integer not older than `last_seen_version`; and the X25519 key is 32 bytes. Anything
/// else, including a member that is missing or of the wrong type, is `false`, never an error. The
/// one error is a trusted key that is not 32 bytes, which is a caller's mistake.
pub fn verify_key_bundle(
    signed: &JsonValue,
    expected: &BundleExpectation<'_>,
) -> Result<bool, SyncError> {
    expect_length(
        "trusted signing key",
        expected.trusted_signing_key,
        ED25519_PUBLIC_BYTES,
    )?;
    let JsonValue::Object(_) = signed else {
        return Ok(false);
    };
    if signed.get("suite") != Some(&JsonValue::Int(i64::from(SUITE_1))) {
        return Ok(false);
    }
    if signed.get("accountId") != Some(&JsonValue::Str(expected.account_id.to_string())) {
        return Ok(false);
    }
    let version = match signed.get("version") {
        Some(JsonValue::Int(version)) if *version >= expected.last_seen_version => *version,
        _ => return Ok(false),
    };
    let public_keys @ JsonValue::Object(_) = (match signed.get("publicKeys") {
        Some(keys) => keys,
        None => return Ok(false),
    }) else {
        return Ok(false);
    };
    let trusted_hex = JsonValue::Str(to_hex(expected.trusted_signing_key));
    if public_keys.get("ed25519") != Some(&trusted_hex) {
        return Ok(false);
    }
    let x25519_is_32_bytes = match public_keys.get("x25519") {
        Some(JsonValue::Str(text)) => from_lower_hex(text).map(|bytes| bytes.len()).ok(),
        _ => None,
    } == Some(X25519_BYTES);
    if !x25519_is_32_bytes {
        return Ok(false);
    }
    let (Some(encrypted_identity), Some(wraps)) =
        (signed.get("encryptedIdentity"), signed.get("wraps"))
    else {
        return Ok(false);
    };
    let mut members = vec![
        ("version", JsonValue::Int(version)),
        ("suite", JsonValue::Int(i64::from(SUITE_1))),
        ("accountId", JsonValue::Str(expected.account_id.to_string())),
        ("publicKeys", public_keys.clone()),
        ("encryptedIdentity", encrypted_identity.clone()),
        ("wraps", wraps.clone()),
    ];
    if let Some(previous) = signed.get("previousEncryptedIdentity") {
        if !is_lower_hex(previous) {
            return Ok(false);
        }
        members.push(("previousEncryptedIdentity", previous.clone()));
    }
    let body = object(members);
    let Ok(canonical) = canonicalize(&body) else {
        return Ok(false);
    };
    let message = concat(&[&utf8(BUNDLE), canonical.as_bytes()]);
    let signature = match signed.get("signature") {
        Some(JsonValue::Str(text)) => from_lower_hex(text).unwrap_or_default(),
        _ => Vec::new(),
    };
    Ok(verify(expected.trusted_signing_key, &message, &signature))
}

/// The safety code of an account: the first 20 bytes of SHA-256(X25519 public ‖ Ed25519 public),
/// shown as five groups of eight decimal digits. Each group is a 4-byte big-endian integer taken
/// mod 10^8 and zero-padded, and the groups are separated by one space.
pub fn safety_code(x25519_public: &[u8], ed25519_public: &[u8]) -> Result<String, SyncError> {
    let x25519 = expect_length("X25519 public key", x25519_public, X25519_BYTES)?;
    let ed25519 = expect_length("Ed25519 public key", ed25519_public, ED25519_PUBLIC_BYTES)?;
    let digest = sha256(&concat(&[x25519, ed25519]));
    let groups: Vec<String> = digest
        .chunks_exact(4)
        .take(5)
        .map(|chunk| {
            let value = u32::from_be_bytes(<[u8; 4]>::try_from(chunk).unwrap_or([0; 4]));
            format!("{:08}", value % 100_000_000)
        })
        .collect();
    Ok(groups.join(" "))
}

#[cfg(test)]
mod tests {
    use super::super::ed25519::ed25519_public_key;
    use super::super::errors::SyncErrorCode;
    use super::super::wraps::RecoveryWrap;
    use super::*;

    const SEED: [u8; 32] = [0x91; 32];
    const ACCOUNT: &str = "0190f5a0-0000-7000-8000-00000000a11c";

    fn bundle(version: i64) -> KeyBundle {
        KeyBundle {
            version,
            account_id: ACCOUNT.to_string(),
            x25519_public: "13".repeat(32),
            ed25519_public: to_hex(&ed25519_public_key(&SEED).unwrap()),
            encrypted_identity: "01aa".to_string(),
            wraps: vec![Wrap::Recovery(RecoveryWrap {
                sealed: "01bb".to_string(),
            })],
            previous_encrypted_identity: None,
        }
    }

    fn expectation(key: &[u8], last_seen: i64) -> BundleExpectation<'_> {
        BundleExpectation {
            trusted_signing_key: key,
            account_id: ACCOUNT,
            last_seen_version: last_seen,
        }
    }

    fn with_member(signed: &JsonValue, name: &str, value: JsonValue) -> JsonValue {
        let JsonValue::Object(members) = signed else {
            panic!("a signed bundle is an object")
        };
        let mut replaced: JsonObject = members
            .iter()
            .filter(|(key, _)| key != name)
            .cloned()
            .collect();
        replaced.push((name.to_string(), value));
        JsonValue::Object(replaced)
    }

    #[test]
    fn signs_over_the_bundle_label_and_the_canonical_signed_fields_and_verifies_under_the_trusted_key()
     {
        let key = ed25519_public_key(&SEED).unwrap();
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        assert!(verify_key_bundle(&signed, &expectation(&key, 1)).unwrap());
        let message = bundle_message(&bundle(1)).unwrap();
        assert!(message.starts_with(BUNDLE.as_bytes()));
    }

    #[test]
    fn a_change_to_any_signed_field_fails_verification() {
        let key = ed25519_public_key(&SEED).unwrap();
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        let tampered = with_member(
            &signed,
            "encryptedIdentity",
            JsonValue::Str("01cc".to_string()),
        );
        assert!(!verify_key_bundle(&tampered, &expectation(&key, 1)).unwrap());
        let tampered_wraps = with_member(&signed, "wraps", JsonValue::Array(vec![]));
        assert!(!verify_key_bundle(&tampered_wraps, &expectation(&key, 1)).unwrap());
    }

    #[test]
    fn re_signing_with_a_new_version_verifies_because_the_version_is_signed() {
        let key = ed25519_public_key(&SEED).unwrap();
        let version_two = sign_key_bundle(&bundle(2), &SEED).unwrap();
        assert!(verify_key_bundle(&version_two, &expectation(&key, 2)).unwrap());
    }

    #[test]
    fn refuses_a_version_older_than_the_last_one_the_device_saw_and_accepts_an_equal_one() {
        let key = ed25519_public_key(&SEED).unwrap();
        let signed = sign_key_bundle(&bundle(3), &SEED).unwrap();
        assert!(!verify_key_bundle(&signed, &expectation(&key, 4)).unwrap());
        assert!(verify_key_bundle(&signed, &expectation(&key, 3)).unwrap());
    }

    #[test]
    fn returns_false_never_an_error_for_a_relay_bundle_with_no_public_keys() {
        let key = ed25519_public_key(&SEED).unwrap();
        let relay = JsonValue::Object(vec![
            ("version".to_string(), JsonValue::Int(1)),
            ("suite".to_string(), JsonValue::Int(1)),
            ("accountId".to_string(), JsonValue::Str(ACCOUNT.to_string())),
            ("signature".to_string(), JsonValue::Str("00".to_string())),
        ]);
        assert!(!verify_key_bundle(&relay, &expectation(&key, 1)).unwrap());
        assert!(!verify_key_bundle(&JsonValue::Null, &expectation(&key, 1)).unwrap());
    }

    #[test]
    fn refuses_a_bundle_for_another_account_or_suite() {
        let key = ed25519_public_key(&SEED).unwrap();
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        let other_account = with_member(&signed, "accountId", JsonValue::Str("other".to_string()));
        assert!(!verify_key_bundle(&other_account, &expectation(&key, 1)).unwrap());
        let other_suite = with_member(&signed, "suite", JsonValue::Int(2));
        assert!(!verify_key_bundle(&other_suite, &expectation(&key, 1)).unwrap());
    }

    #[test]
    fn refuses_a_signature_by_another_key_and_a_bundle_whose_key_is_not_the_trusted_one() {
        let other_key = ed25519_public_key(&[0x92u8; 32]).unwrap();
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        assert!(!verify_key_bundle(&signed, &expectation(&other_key, 1)).unwrap());
        let mut bundle_under_other = bundle(1);
        bundle_under_other.ed25519_public = to_hex(&other_key);
        let forged = sign_key_bundle(&bundle_under_other, &[0x92u8; 32]).unwrap();
        let trusted = ed25519_public_key(&SEED).unwrap();
        assert!(!verify_key_bundle(&forged, &expectation(&trusted, 1)).unwrap());
    }

    #[test]
    fn the_relay_attack_old_wraps_a_raised_version_swapped_keys_and_its_own_signature_are_refused()
    {
        let key = ed25519_public_key(&SEED).unwrap();
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        let raised = with_member(&signed, "version", JsonValue::Int(9));
        assert!(!verify_key_bundle(&raised, &expectation(&key, 1)).unwrap());
        let relay_key = [0x93u8; 32];
        let mut relay_bundle = bundle(9);
        relay_bundle.ed25519_public = to_hex(&ed25519_public_key(&relay_key).unwrap());
        let relay_signed = sign_key_bundle(&relay_bundle, &relay_key).unwrap();
        assert!(!verify_key_bundle(&relay_signed, &expectation(&key, 1)).unwrap());
    }

    #[test]
    fn a_malformed_signature_a_non_hex_key_a_wrong_length_x25519_key_or_a_non_integer_version_is_refused()
     {
        let key = ed25519_public_key(&SEED).unwrap();
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        let no_signature = with_member(&signed, "signature", JsonValue::Int(7));
        assert!(!verify_key_bundle(&no_signature, &expectation(&key, 1)).unwrap());
        let bad_signature = with_member(&signed, "signature", JsonValue::Str("zz".to_string()));
        assert!(!verify_key_bundle(&bad_signature, &expectation(&key, 1)).unwrap());
        let short_x25519 = JsonValue::Object(vec![
            ("x25519".to_string(), JsonValue::Str("13".to_string())),
            ("ed25519".to_string(), JsonValue::Str(to_hex(&key))),
        ]);
        let with_short = with_member(&signed, "publicKeys", short_x25519);
        assert!(!verify_key_bundle(&with_short, &expectation(&key, 1)).unwrap());
        let text_version = with_member(&signed, "version", JsonValue::Str("1".to_string()));
        assert!(!verify_key_bundle(&text_version, &expectation(&key, 1)).unwrap());
        let fractional_version = with_member(&signed, "version", JsonValue::Float(1.5));
        assert!(!verify_key_bundle(&fractional_version, &expectation(&key, 1)).unwrap());
    }

    #[test]
    fn a_trusted_key_that_is_not_32_bytes_is_a_caller_error() {
        let signed = sign_key_bundle(&bundle(1), &SEED).unwrap();
        assert_eq!(
            verify_key_bundle(&signed, &expectation(&[0u8; 31], 1))
                .unwrap_err()
                .code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn a_missing_encrypted_identity_or_wraps_or_signature_is_false() {
        let key = ed25519_public_key(&SEED).unwrap();
        let JsonValue::Object(members) = sign_key_bundle(&bundle(1), &SEED).unwrap() else {
            panic!("a signed bundle is an object")
        };
        for name in ["encryptedIdentity", "wraps", "signature"] {
            let without: JsonObject = members.iter().filter(|(k, _)| k != name).cloned().collect();
            assert!(
                !verify_key_bundle(&JsonValue::Object(without), &expectation(&key, 1)).unwrap(),
                "{name}"
            );
        }
    }

    #[test]
    fn a_safety_code_is_five_groups_of_eight_digits_and_changes_with_the_identity() {
        let x25519 = [0x11u8; 32];
        let ed25519 = ed25519_public_key(&SEED).unwrap();
        let code = safety_code(&x25519, &ed25519).unwrap();
        let groups: Vec<&str> = code.split(' ').collect();
        assert_eq!(groups.len(), 5);
        assert!(
            groups
                .iter()
                .all(|group| group.len() == 8 && group.bytes().all(|b| b.is_ascii_digit()))
        );
        assert_ne!(code, safety_code(&[0x12u8; 32], &ed25519).unwrap());
    }

    #[test]
    fn a_safety_code_refuses_a_public_key_that_is_not_32_bytes() {
        assert_eq!(
            safety_code(&[0u8; 31], &[0u8; 32]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            safety_code(&[0u8; 32], &[0u8; 31]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }
}
