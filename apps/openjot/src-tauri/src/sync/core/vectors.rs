//! The vector harness (OpenJot ADR 0024, decision 2). It reads the committed vector files of
//! `packages/sync-core/vectors/` in place, runs each case's op through this crate's core, and checks
//! that the derived outputs equal the committed ones.
//!
//! [`run_case`] mirrors `runCase(op, inputs)` in `packages/sync-core/scripts/vectors/ops.ts`: an op
//! that fails with a `SyncError` returns `{error: code}`, as the TypeScript op does. The guard test
//! fails on any op in a top-level vector file that [`HANDLED_OPS`] and [`PENDING_OPS`] do not list.
//!
//! Two things differ from a plain `serde_json` read. A vector may hold a lone surrogate (`jcs.json`
//! and `wire.json` do), which `serde_json` refuses, so this module has its own reader, and a value
//! is held as [`JsonValue`]. And the signature op records noble's ZIP-215 verdict beside the strict
//! one, which [`zip215_accepts`] reproduces with curve25519-dalek.

use std::path::Path;

use curve25519_dalek::constants::ED25519_BASEPOINT_POINT;
use curve25519_dalek::edwards::{CompressedEdwardsY, EdwardsPoint};
use curve25519_dalek::scalar::Scalar;
use curve25519_dalek::traits::IsIdentity;
use sha2::{Digest, Sha512};

use super::bundle::{
    BundleExpectation, KeyBundle, bundle_message, safety_code, sign_key_bundle, verify_key_bundle,
};
use super::bytes::{FixedRandom, from_hex, to_hex, utf8};
use super::change::{Cause, ChangeFields, change_message, sign_change, verify_change};
use super::ed25519::{ed25519_public_key, verify, x25519_public_key};
use super::envelope::{envelope_info, key_commit, open_envelope, seal_envelope};
use super::errors::{SyncError, SyncErrorCode};
use super::hpke::hpke_open;
use super::identity::{make_identity, open_identity, seal_identity};
use super::jcs::{JsonObject, JsonValue, canonicalize, number, object};
use super::labels::label;
use super::password::{Argon2Params, derive_argon2_key};
use super::password_wrap::{
    open_password_wrap, unwrap_ark_with_password, wrap_ark_with_password,
    wrap_ark_with_password_unchecked,
};
use super::record::{
    DecryptInput, RecordInput, blind_id, decrypt_record, encrypt_record, record_aad, record_key,
};
use super::record_plaintext::RecordPlaintext;
use super::recovery_key::{decode_recovery_key, encode_recovery_key};
use super::suite::open;
use super::wraps::{
    Wrap, unwrap_ark_with_emergency_kit, unwrap_ark_with_recovery_key, wrap_ark_with_emergency_kit,
    wrap_ark_with_recovery_key,
};

/// The committed vectors, read in place. This file is `apps/openjot/src-tauri/src/sync/core/`.
const VECTORS: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../../packages/sync-core/vectors/"
);

/// The ops this PR runs (#1355 PR 1). Each one's cases are run and checked against the committed
/// outputs.
const HANDLED_OPS: &[&str] = &[
    "jcs",
    "label",
    "signature",
    "record-key",
    "blind-id",
    "record",
    "envelope",
    "bundle",
    "password-kdf",
    "password-wrap",
    "password-open",
    "password-unwrap",
    "recovery-key-encode",
    "recovery-key-decode",
    "recovery-wrap",
    "emergency-wrap",
    "recovery-unwrap",
    "emergency-unwrap",
    "change-sign",
    "change-verify",
    "aead-open",
    "record-decrypt",
    "envelope-open",
    "hpke-open",
    "bundle-verify",
];

/// The ops PR 2 ports. A case with one of these ops is not run yet, and the guard test checks that
/// each one is still named in a vector.
const PENDING_OPS: &[&str] = &[
    "clock-tick",         // #1355 PR 2
    "clock-receive",      // #1355 PR 2
    "clock-parse",        // #1355 PR 2
    "merge-records",      // #1355 PR 2
    "set-field",          // #1355 PR 2
    "state-hash",         // #1355 PR 2
    "cause-check",        // #1355 PR 2
    "deletion-sign",      // #1355 PR 2
    "deletion-check",     // #1355 PR 2
    "deletion-wire",      // #1355 PR 2
    "should-hold",        // #1355 PR 2
    "ledger-shape",       // #1355 PR 2
    "ledger-transaction", // #1355 PR 2
    "ledger-account",     // #1355 PR 2
    "log-trace",          // #1355 PR 2
    "log-replay",         // #1355 PR 2
    "validity-check",     // #1355 PR 2
    "wire-push",          // #1355 PR 2
    "wire-pull",          // #1355 PR 2
    "wire-pull-response", // #1355 PR 2
    "wire-log-append",    // #1355 PR 2
];

/// The top-level files that hold data for PR 2's ops rather than cases.
const FIXTURE_FILES: &[&str] = &["currencies.json", "log-fixtures.json"];

// ---------------------------------------------------------------------------------------------
// The reader: a vector file's JSON, as JavaScript's `JSON.parse` reads it.
// ---------------------------------------------------------------------------------------------

/// Parses a JSON document. It reads numbers as JavaScript does (through an `f64`, so `1e2` is the
/// integer 100), keeps the last value of a repeated key, and reads a string whose escapes form a
/// lone surrogate as [`JsonValue::IllFormed`].
pub fn parse(text: &str) -> Result<JsonValue, String> {
    let mut reader = Reader { text, at: 0 };
    let value = reader.value()?;
    reader.skip_space();
    if reader.at != text.len() {
        return Err(format!("trailing characters at byte {}", reader.at));
    }
    Ok(value)
}

struct Reader<'a> {
    text: &'a str,
    at: usize,
}

impl Reader<'_> {
    fn rest(&self) -> &str {
        self.text.get(self.at..).unwrap_or("")
    }

    fn peek(&self) -> Option<u8> {
        self.text.as_bytes().get(self.at).copied()
    }

    fn skip_space(&mut self) {
        while let Some(b' ' | b'\t' | b'\n' | b'\r') = self.peek() {
            self.at += 1;
        }
    }

    fn eat(&mut self, byte: u8) -> Result<(), String> {
        if self.peek() == Some(byte) {
            self.at += 1;
            Ok(())
        } else {
            Err(format!(
                "expected `{}` at byte {}",
                char::from(byte),
                self.at
            ))
        }
    }

    fn value(&mut self) -> Result<JsonValue, String> {
        self.skip_space();
        match self.peek() {
            Some(b'{') => self.object(),
            Some(b'[') => self.array(),
            Some(b'"') => Ok(match self.text_member()? {
                Some(text) => JsonValue::Str(text),
                None => JsonValue::IllFormed,
            }),
            Some(b't') => self.word("true", JsonValue::Bool(true)),
            Some(b'f') => self.word("false", JsonValue::Bool(false)),
            Some(b'n') => self.word("null", JsonValue::Null),
            Some(b'-' | b'0'..=b'9') => self.number(),
            _ => Err(format!("unexpected character at byte {}", self.at)),
        }
    }

    fn word(&mut self, word: &str, value: JsonValue) -> Result<JsonValue, String> {
        if self.rest().starts_with(word) {
            self.at += word.len();
            Ok(value)
        } else {
            Err(format!("bad literal at byte {}", self.at))
        }
    }

    fn number(&mut self) -> Result<JsonValue, String> {
        let start = self.at;
        while let Some(b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9') = self.peek() {
            self.at += 1;
        }
        let token = self
            .text
            .get(start..self.at)
            .ok_or_else(|| "a number is not text".to_string())?;
        let parsed: f64 = token.parse().map_err(|_| format!("bad number `{token}`"))?;
        Ok(number(parsed))
    }

    /// A string's text, or `None` when its UTF-16 form holds a lone surrogate.
    fn text_member(&mut self) -> Result<Option<String>, String> {
        self.eat(b'"')?;
        let mut units: Vec<u16> = Vec::new();
        loop {
            let Some(character) = self.rest().chars().next() else {
                return Err("an unterminated string".to_string());
            };
            self.at += character.len_utf8();
            match character {
                '"' => break,
                '\\' => units.push(self.escape()?),
                other => {
                    let mut buffer = [0u16; 2];
                    units.extend_from_slice(other.encode_utf16(&mut buffer));
                }
            }
        }
        Ok(String::from_utf16(&units).ok())
    }

    /// One escape after a backslash, as the UTF-16 unit it stands for.
    fn escape(&mut self) -> Result<u16, String> {
        let Some(escape) = self.rest().chars().next() else {
            return Err("an unterminated escape".to_string());
        };
        self.at += escape.len_utf8();
        Ok(match escape {
            '"' => 0x22,
            '\\' => 0x5c,
            '/' => 0x2f,
            'b' => 0x08,
            'f' => 0x0c,
            'n' => 0x0a,
            'r' => 0x0d,
            't' => 0x09,
            'u' => {
                let digits = self
                    .text
                    .get(self.at..self.at + 4)
                    .ok_or_else(|| "a short \\u escape".to_string())?;
                let unit =
                    u16::from_str_radix(digits, 16).map_err(|_| "a bad \\u escape".to_string())?;
                self.at += 4;
                unit
            }
            other => return Err(format!("a bad escape `\\{other}`")),
        })
    }

    fn object(&mut self) -> Result<JsonValue, String> {
        self.eat(b'{')?;
        let mut members: JsonObject = Vec::new();
        self.skip_space();
        if self.peek() == Some(b'}') {
            self.at += 1;
            return Ok(JsonValue::Object(members));
        }
        loop {
            self.skip_space();
            let key = self
                .text_member()?
                .ok_or_else(|| "a key with a lone surrogate is not supported".to_string())?;
            self.skip_space();
            self.eat(b':')?;
            let value = self.value()?;
            match members.iter().position(|(name, _)| *name == key) {
                Some(index) => members[index].1 = value,
                None => members.push((key, value)),
            }
            self.skip_space();
            match self.peek() {
                Some(b',') => self.at += 1,
                Some(b'}') => {
                    self.at += 1;
                    break;
                }
                _ => return Err(format!("expected `,` or `}}` at byte {}", self.at)),
            }
        }
        Ok(JsonValue::Object(members))
    }

    fn array(&mut self) -> Result<JsonValue, String> {
        self.eat(b'[')?;
        let mut items = Vec::new();
        self.skip_space();
        if self.peek() == Some(b']') {
            self.at += 1;
            return Ok(JsonValue::Array(items));
        }
        loop {
            items.push(self.value()?);
            self.skip_space();
            match self.peek() {
                Some(b',') => self.at += 1,
                Some(b']') => {
                    self.at += 1;
                    break;
                }
                _ => return Err(format!("expected `,` or `]` at byte {}", self.at)),
            }
        }
        Ok(JsonValue::Array(items))
    }
}

// ---------------------------------------------------------------------------------------------
// Comparing and showing values.
// ---------------------------------------------------------------------------------------------

/// Equal as JSON values: object members match by name, so their order does not matter.
fn same_json(actual: &JsonValue, expected: &JsonValue) -> bool {
    match (actual, expected) {
        (JsonValue::Null, JsonValue::Null) | (JsonValue::IllFormed, JsonValue::IllFormed) => true,
        (JsonValue::Bool(a), JsonValue::Bool(b)) => a == b,
        (JsonValue::Int(a), JsonValue::Int(b)) => a == b,
        (JsonValue::Float(a), JsonValue::Float(b)) => a == b,
        (JsonValue::Str(a), JsonValue::Str(b)) => a == b,
        (JsonValue::Array(a), JsonValue::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b.iter()).all(|(x, y)| same_json(x, y))
        }
        (JsonValue::Object(a), JsonValue::Object(b)) => {
            a.len() == b.len()
                && a.iter().all(|(key, value)| {
                    b.iter()
                        .any(|(other, other_value)| other == key && same_json(value, other_value))
                })
        }
        _ => false,
    }
}

/// A value as compact JSON-like text, for a failure message and the reader's own tests.
fn show(value: &JsonValue) -> String {
    match value {
        JsonValue::Null => "null".to_string(),
        JsonValue::Bool(flag) => flag.to_string(),
        JsonValue::Int(integer) => integer.to_string(),
        JsonValue::Float(float) => float.to_string(),
        JsonValue::Str(text) => format!("{text:?}"),
        JsonValue::IllFormed => "<a lone surrogate>".to_string(),
        JsonValue::Array(items) => {
            format!("[{}]", items.iter().map(show).collect::<Vec<_>>().join(","))
        }
        JsonValue::Object(members) => format!(
            "{{{}}}",
            members
                .iter()
                .map(|(key, item)| format!("{key:?}:{}", show(item)))
                .collect::<Vec<_>>()
                .join(",")
        ),
    }
}

/// Whether a value holds a `{"log": …}` or `{"repeat": …}` reference anywhere. `build.ts` expands
/// those before it runs an op (`expandInputs`); the PR 1 cases hold none, and this keeps that true.
fn has_reference(value: &JsonValue) -> bool {
    match value {
        JsonValue::Object(members) => members
            .iter()
            .any(|(key, item)| key == "log" || key == "repeat" || has_reference(item)),
        JsonValue::Array(items) => items.iter().any(has_reference),
        _ => false,
    }
}

// ---------------------------------------------------------------------------------------------
// The dispatcher: `runCase(op, inputs)`.
// ---------------------------------------------------------------------------------------------

/// Runs one op on its inputs and returns the outputs the TypeScript op returns. A `SyncError` is
/// part of the expected output and becomes `{error: code}`. A vector whose inputs have the wrong
/// shape is a broken vector, not a refusal, so the input helpers panic on it.
pub fn run_case(op: &str, inputs: &JsonValue) -> JsonValue {
    let outcome = match op {
        "label" => label_op(inputs),
        "jcs" => jcs_op(inputs),
        "blind-id" => blind_id_op(inputs),
        "record-key" => record_key_op(inputs),
        "password-kdf" => password_kdf_op(inputs),
        "password-wrap" => password_wrap_op(inputs),
        "password-open" => password_open_op(inputs),
        "password-unwrap" => password_unwrap_op(inputs),
        "recovery-key-encode" => recovery_key_encode_op(inputs),
        "recovery-key-decode" => recovery_key_decode_op(inputs),
        "recovery-wrap" => recovery_wrap_op(inputs),
        "recovery-unwrap" => recovery_unwrap_op(inputs),
        "emergency-wrap" => emergency_wrap_op(inputs),
        "emergency-unwrap" => emergency_unwrap_op(inputs),
        "bundle" => bundle_op(inputs),
        "bundle-verify" => bundle_verify_op(inputs),
        "record" => record_op(inputs),
        "record-decrypt" => record_decrypt_op(inputs),
        "aead-open" => aead_open_op(inputs),
        "change-sign" => change_sign_op(inputs),
        "change-verify" => change_verify_op(inputs),
        "envelope" => envelope_op(inputs),
        "envelope-open" => envelope_open_op(inputs),
        "hpke-open" => hpke_open_op(inputs),
        "signature" => signature_op(inputs),
        other => panic!("the harness does not handle the op `{other}`"),
    };
    match outcome {
        Ok(output) => output,
        Err(error) => object(vec![(
            "error",
            JsonValue::Str(error.code.as_str().to_string()),
        )]),
    }
}

/// A named input of a case. A missing input is a broken vector.
fn input<'a>(inputs: &'a JsonValue, name: &str) -> &'a JsonValue {
    inputs
        .get(name)
        .unwrap_or_else(|| panic!("the vector input `{name}` is missing"))
}

/// A named text input.
fn text<'a>(inputs: &'a JsonValue, name: &str) -> &'a str {
    match input(inputs, name) {
        JsonValue::Str(text) => text,
        _ => panic!("the vector input `{name}` must be a string"),
    }
}

/// A named hexadecimal input. Bad hex is an `invalid-input` error, as `fromHex` throws it.
fn hex(inputs: &JsonValue, name: &str) -> Result<Vec<u8>, SyncError> {
    from_hex(text(inputs, name))
}

/// A named integer input. A number that is not an integer is `invalid-input`.
fn int(inputs: &JsonValue, name: &str) -> Result<i64, SyncError> {
    match input(inputs, name) {
        JsonValue::Int(value) => Ok(*value),
        JsonValue::Float(_) => Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            format!("{name} must be an integer"),
        )),
        _ => panic!("the vector input `{name}` must be a number"),
    }
}

/// The Argon2id parameters of a case's `m`, `t` and `p` inputs.
fn params(inputs: &JsonValue) -> Result<Argon2Params, SyncError> {
    Ok(Argon2Params {
        m: int(inputs, "m")?,
        t: int(inputs, "t")?,
        p: int(inputs, "p")?,
    })
}

/// The random stream of a case, which the TypeScript `streamOf` reads as one hex string.
fn stream(inputs: &JsonValue) -> Result<FixedRandom, SyncError> {
    FixedRandom::from_hex(text(inputs, "random"))
}

/// Panics when a stream was not used up, because the vector's bytes then do not match the draws.
fn assert_used(random: &FixedRandom) {
    assert_eq!(
        random.remaining(),
        0,
        "the vector's random stream has unused bytes"
    );
}

fn hex_out(bytes: &[u8]) -> JsonValue {
    JsonValue::Str(to_hex(bytes))
}

fn wrap_out(wrap: &Wrap) -> JsonValue {
    object(vec![("wrap", wrap.to_json())])
}

/// The result of an op that returns one member.
fn one(name: &str, value: JsonValue) -> Result<JsonValue, SyncError> {
    Ok(object(vec![(name, value)]))
}

/// The members of a JSON object input, as a record's fields. A non-object is a broken vector.
fn members(value: &JsonValue) -> JsonObject {
    match value {
        JsonValue::Object(members) => members.clone(),
        _ => panic!("a record's fields must be a JSON object"),
    }
}

/// A change's signed fields, read from a case's inputs in the order `ops-change.ts` reads them.
/// A `cause` that is absent or `"restore"` is taken as it is, and a number is a log entry.
struct ChangeInputs {
    space_id: Vec<u8>,
    author: String,
    epoch: i64,
    log_head: Vec<u8>,
    blind_id: Vec<u8>,
    ciphertext: Vec<u8>,
    cause: Option<Cause>,
}

impl ChangeInputs {
    fn read(inputs: &JsonValue) -> Result<Self, SyncError> {
        let space_id = hex(inputs, "spaceId")?;
        let author = text(inputs, "author").to_string();
        let epoch = int(inputs, "epoch")?;
        let log_head = hex(inputs, "logHead")?;
        let blind_id = hex(inputs, "blindId")?;
        let ciphertext = hex(inputs, "ciphertext")?;
        let cause = match inputs.get("cause") {
            None => None,
            Some(JsonValue::Str(word)) if word == "restore" => Some(Cause::Restore),
            Some(_) => Some(Cause::Entry(int(inputs, "cause")?)),
        };
        Ok(Self {
            space_id,
            author,
            epoch,
            log_head,
            blind_id,
            ciphertext,
            cause,
        })
    }

    fn fields(&self) -> ChangeFields<'_> {
        ChangeFields {
            space_id: &self.space_id,
            author: &self.author,
            epoch: self.epoch,
            log_head: &self.log_head,
            blind_id: &self.blind_id,
            ciphertext: &self.ciphertext,
            cause: self.cause,
        }
    }
}

// ---------------------------------------------------------------------------------------------
// The ops. Each one follows its TypeScript op in `scripts/vectors/ops-*.ts`, input for input.
// ---------------------------------------------------------------------------------------------

fn label_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let label_text = label(text(inputs, "name"))
        .ok_or_else(|| SyncError::new(SyncErrorCode::InvalidInput, "an unknown label name"))?;
    Ok(object(vec![
        ("text", JsonValue::Str(label_text.to_string())),
        ("hex", hex_out(&utf8(label_text))),
    ]))
}

fn jcs_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let value = inputs
        .get("value")
        .ok_or_else(|| SyncError::new(SyncErrorCode::InvalidJsonValue, "a value is missing"))?;
    one("canonical", JsonValue::Str(canonicalize(value)?))
}

fn blind_id_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let index_key = hex(inputs, "indexKey")?;
    let blind = blind_id(&index_key, text(inputs, "type"), text(inputs, "id"))?;
    one("blindIdHex", hex_out(&blind))
}

fn record_key_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    one(
        "recordKeyHex",
        hex_out(&record_key(&hex(inputs, "spaceKey")?)?),
    )
}

fn password_kdf_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let key = derive_argon2_key(
        text(inputs, "password"),
        &hex(inputs, "salt")?,
        &params(inputs)?,
    )?;
    one("keyHex", hex_out(&key))
}

fn password_wrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let wrap = wrap_ark_with_password_unchecked(
        &hex(inputs, "ark")?,
        text(inputs, "password"),
        text(inputs, "accountId"),
        &params(inputs)?,
        &mut random,
    )?;
    assert_used(&random);
    Ok(wrap_out(&Wrap::Password(wrap)))
}

fn password_open_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = open_password_wrap(
        input(inputs, "wrap"),
        text(inputs, "password"),
        text(inputs, "accountId"),
        &params(inputs)?,
    )?;
    one("arkHex", hex_out(&ark))
}

fn password_unwrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = unwrap_ark_with_password(
        input(inputs, "wrap"),
        text(inputs, "password"),
        text(inputs, "accountId"),
    )?;
    one("arkHex", hex_out(&ark))
}

fn recovery_key_encode_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    one(
        "text",
        JsonValue::Str(encode_recovery_key(&hex(inputs, "keyHex")?)?),
    )
}

fn recovery_key_decode_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    one(
        "keyHex",
        hex_out(&decode_recovery_key(text(inputs, "text"))?),
    )
}

fn recovery_wrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let wrap = wrap_ark_with_recovery_key(
        &hex(inputs, "ark")?,
        &hex(inputs, "recoveryKey")?,
        &mut random,
    )?;
    assert_used(&random);
    Ok(wrap_out(&Wrap::Recovery(wrap)))
}

fn recovery_unwrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = unwrap_ark_with_recovery_key(input(inputs, "wrap"), &hex(inputs, "recoveryKey")?)?;
    one("arkHex", hex_out(&ark))
}

fn emergency_wrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let wrap = wrap_ark_with_emergency_kit(
        &hex(inputs, "ark")?,
        &hex(inputs, "kitKey")?,
        text(inputs, "kitId"),
        &mut random,
    )?;
    assert_used(&random);
    Ok(wrap_out(&Wrap::Emergency(wrap)))
}

fn emergency_unwrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = unwrap_ark_with_emergency_kit(input(inputs, "wrap"), &hex(inputs, "kitKey")?)?;
    one("arkHex", hex_out(&ark))
}

/// The bundle op: an identity, the three wraps, the signed bundle, and every check of it. The draws
/// happen in `ops-bundle.ts`'s order, and the stream must be used up.
fn bundle_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let account_id = text(inputs, "accountId");
    let ark = hex(inputs, "ark")?;
    let password = text(inputs, "password");
    let recovery_key = hex(inputs, "recoveryKey")?;
    let kit_key = hex(inputs, "kitKey")?;
    let kit_id = text(inputs, "kitId");
    let identity = make_identity(&mut random)?;
    let encrypted_identity = seal_identity(&ark, &identity, &mut random)?;
    let password_wrap = wrap_ark_with_password(&ark, password, account_id, None, &mut random)?;
    let recovery = wrap_ark_with_recovery_key(&ark, &recovery_key, &mut random)?;
    let emergency = wrap_ark_with_emergency_kit(&ark, &kit_key, kit_id, &mut random)?;
    assert_used(&random);
    let body = KeyBundle {
        version: int(inputs, "version")?,
        account_id: account_id.to_string(),
        x25519_public: to_hex(&identity.x25519_public),
        ed25519_public: to_hex(&identity.ed25519_public),
        encrypted_identity: encrypted_identity.clone(),
        wraps: vec![
            Wrap::Password(password_wrap.clone()),
            Wrap::Recovery(recovery.clone()),
            Wrap::Emergency(emergency.clone()),
        ],
    };
    let signed = sign_key_bundle(&body, &identity.ed25519_seed)?;
    let verifies = verify_key_bundle(
        &signed,
        &BundleExpectation {
            trusted_signing_key: &identity.ed25519_public,
            account_id,
            last_seen_version: 1,
        },
    )?;
    let opened = open_identity(&ark, &encrypted_identity)?;
    let unwrapped = object(vec![
        (
            "password",
            hex_out(&unwrap_ark_with_password(
                &Wrap::Password(password_wrap).to_json(),
                password,
                account_id,
            )?),
        ),
        (
            "recovery",
            hex_out(&unwrap_ark_with_recovery_key(
                &Wrap::Recovery(recovery).to_json(),
                &recovery_key,
            )?),
        ),
        (
            "emergency",
            hex_out(&unwrap_ark_with_emergency_kit(
                &Wrap::Emergency(emergency).to_json(),
                &kit_key,
            )?),
        ),
    ]);
    Ok(object(vec![
        ("signed", signed),
        ("signedMessageHex", hex_out(&bundle_message(&body)?)),
        ("verifies", JsonValue::Bool(verifies)),
        (
            "safetyCode",
            JsonValue::Str(safety_code(
                &identity.x25519_public,
                &identity.ed25519_public,
            )?),
        ),
        ("openedIdentityX25519Hex", hex_out(&opened.x25519_private)),
        ("unwrapped", unwrapped),
    ]))
}

fn bundle_verify_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let trusted = hex(inputs, "trustedSigningKey")?;
    let verifies = verify_key_bundle(
        input(inputs, "signed"),
        &BundleExpectation {
            trusted_signing_key: &trusted,
            account_id: text(inputs, "accountId"),
            last_seen_version: int(inputs, "lastSeenVersion")?,
        },
    )?;
    one("verifies", JsonValue::Bool(verifies))
}

/// The record op: encrypt, then sign the change, then check every output `ops-records.ts` gives.
fn record_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let space_id = hex(inputs, "spaceId")?;
    let space_key = hex(inputs, "spaceKey")?;
    let index_key = hex(inputs, "indexKey")?;
    let epoch = int(inputs, "epoch")?;
    let record_type = text(inputs, "type");
    let id = text(inputs, "id");
    let fields = members(input(inputs, "fields"));
    let device = text(inputs, "device");
    let seed = hex(inputs, "authorSeed")?;
    let author = text(inputs, "author");
    let log_head = hex(inputs, "logHead")?;
    let record = encrypt_record(
        &RecordInput {
            space_key: &space_key,
            index_key: &index_key,
            space_id: &space_id,
            epoch,
            record_type,
            id,
            fields: &fields,
            device,
        },
        &mut random,
    )?;
    assert_used(&random);
    let change = ChangeFields {
        space_id: &space_id,
        author,
        epoch,
        log_head: &log_head,
        blind_id: &record.blind_id,
        ciphertext: &record.ciphertext,
        cause: None,
    };
    let signature = sign_change(&seed, &change)?;
    let public_key = ed25519_public_key(&seed)?;
    let plaintext = RecordPlaintext {
        r#type: record_type.to_string(),
        id: id.to_string(),
        fields: fields.clone(),
        device: device.to_string(),
    };
    let decrypted = decrypt_record(&DecryptInput {
        space_key: &space_key,
        index_key: &index_key,
        space_id: &space_id,
        epoch,
        blind_id: &record.blind_id,
        ciphertext: &record.ciphertext,
    })?;
    Ok(object(vec![
        ("recordKeyHex", hex_out(&record_key(&space_key)?)),
        ("blindIdHex", hex_out(&record.blind_id)),
        (
            "plaintextHex",
            hex_out(&utf8(&canonicalize(&plaintext.to_json())?)),
        ),
        (
            "aadHex",
            hex_out(&record_aad(&space_id, epoch, &record.blind_id)?),
        ),
        ("ciphertextHex", hex_out(&record.ciphertext)),
        ("changeMessageHex", hex_out(&change_message(&change)?)),
        ("publicKeyHex", hex_out(&public_key)),
        ("signatureHex", hex_out(&signature)),
        (
            "verifies",
            JsonValue::Bool(verify_change(&public_key, &signature, &change)?),
        ),
        ("decrypted", decrypted.to_json()),
    ]))
}

fn record_decrypt_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let space_key = hex(inputs, "spaceKey")?;
    let index_key = hex(inputs, "indexKey")?;
    let space_id = hex(inputs, "spaceId")?;
    let epoch = int(inputs, "epoch")?;
    let blind = hex(inputs, "blindId")?;
    let ciphertext = hex(inputs, "ciphertext")?;
    let record = decrypt_record(&DecryptInput {
        space_key: &space_key,
        index_key: &index_key,
        space_id: &space_id,
        epoch,
        blind_id: &blind,
        ciphertext: &ciphertext,
    })?;
    one("record", record.to_json())
}

fn aead_open_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let key = hex(inputs, "key")?;
    let sealed = hex(inputs, "sealedHex")?;
    let aad = hex(inputs, "aadHex")?;
    one("plaintextHex", hex_out(&open(&key, &sealed, &aad)?))
}

fn change_sign_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let seed = hex(inputs, "authorSeed")?;
    let change = ChangeInputs::read(inputs)?;
    Ok(object(vec![
        (
            "changeMessageHex",
            hex_out(&change_message(&change.fields())?),
        ),
        ("publicKeyHex", hex_out(&ed25519_public_key(&seed)?)),
        (
            "signatureHex",
            hex_out(&sign_change(&seed, &change.fields())?),
        ),
    ]))
}

fn change_verify_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let public_key = hex(inputs, "publicKeyHex")?;
    let signature = hex(inputs, "signatureHex")?;
    let change = ChangeInputs::read(inputs)?;
    one(
        "verifies",
        JsonValue::Bool(verify_change(&public_key, &signature, &change.fields())?),
    )
}

fn envelope_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let recipient_private = hex(inputs, "recipientPrivate")?;
    let recipient_id = text(inputs, "recipientId");
    let space_id = hex(inputs, "spaceId")?;
    let epoch = int(inputs, "epoch")?;
    let space_key = hex(inputs, "spaceKey")?;
    let index_key = hex(inputs, "indexKey")?;
    let recipient_public = x25519_public_key(&recipient_private)?;
    let envelope = seal_envelope(
        &recipient_public,
        recipient_id,
        &space_id,
        epoch,
        &space_key,
        &index_key,
        &mut random,
    )?;
    assert_used(&random);
    let commit = key_commit(&space_id, epoch, &space_key, &index_key)?;
    let opened = open_envelope(
        &recipient_private,
        recipient_id,
        &space_id,
        epoch,
        &envelope,
        &commit,
    )?;
    Ok(object(vec![
        ("recipientPublicHex", hex_out(&recipient_public)),
        (
            "infoHex",
            hex_out(&envelope_info(&space_id, epoch, recipient_id)?),
        ),
        ("keyCommitHex", hex_out(&commit)),
        ("envelopeHex", hex_out(&envelope)),
        ("openedSpaceKeyHex", hex_out(&opened.space_key)),
        ("openedIndexKeyHex", hex_out(&opened.index_key)),
    ]))
}

fn envelope_open_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let recipient_private = hex(inputs, "recipientPrivate")?;
    let space_id = hex(inputs, "spaceId")?;
    let envelope = hex(inputs, "envelopeHex")?;
    let expected_commit = hex(inputs, "expectedCommit")?;
    let opened = open_envelope(
        &recipient_private,
        text(inputs, "recipientId"),
        &space_id,
        int(inputs, "epoch")?,
        &envelope,
        &expected_commit,
    )?;
    Ok(object(vec![
        ("openedSpaceKeyHex", hex_out(&opened.space_key)),
        ("openedIndexKeyHex", hex_out(&opened.index_key)),
    ]))
}

fn hpke_open_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let recipient_private = hex(inputs, "recipientPrivate")?;
    let info = hex(inputs, "info")?;
    let sealed = hex(inputs, "sealedHex")?;
    one(
        "plaintextHex",
        hex_out(&hpke_open(&recipient_private, &info, &sealed)?),
    )
}

/// The signature op: the strict verdict, and noble's ZIP-215 verdict beside it.
fn signature_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let public_key = hex(inputs, "publicKey")?;
    let message = hex(inputs, "message")?;
    let signature = hex(inputs, "signature")?;
    Ok(object(vec![
        (
            "strict",
            JsonValue::Bool(verify(&public_key, &message, &signature)),
        ),
        (
            "zip215",
            JsonValue::Bool(zip215_accepts(&public_key, &message, &signature)),
        ),
    ]))
}

/// noble's ZIP-215 mode, which the vectors record beside the strict verdict. Its point decoding is
/// lenient (curve25519-dalek decompresses a non-canonical y), S must be canonical, and the check is
/// the cofactored equation `8([S]B − R − [k]A) = 0`. This is a cross-check for the vectors only:
/// nothing in the core trusts it.
fn zip215_accepts(public_key: &[u8], message: &[u8], signature: &[u8]) -> bool {
    let Ok(public_key) = <[u8; 32]>::try_from(public_key) else {
        return false;
    };
    let Ok(signature) = ed25519_dalek::Signature::from_slice(signature) else {
        return false;
    };
    let r_bytes = *signature.r_bytes();
    let Some(s) = Option::<Scalar>::from(Scalar::from_canonical_bytes(*signature.s_bytes())) else {
        return false;
    };
    let (Some(a), Some(r)) = (
        CompressedEdwardsY(public_key).decompress(),
        CompressedEdwardsY(r_bytes).decompress(),
    ) else {
        return false;
    };
    let k = Scalar::from_hash(
        Sha512::new()
            .chain_update(r_bytes)
            .chain_update(public_key)
            .chain_update(message),
    );
    let combined: EdwardsPoint = ED25519_BASEPOINT_POINT * s - r - a * k;
    combined.mul_by_cofactor().is_identity()
}

// ---------------------------------------------------------------------------------------------
// The tests: one per vector file, and the guard.
// ---------------------------------------------------------------------------------------------

/// Reads a top-level vector file, in place.
fn load(name: &str) -> JsonValue {
    let path = Path::new(VECTORS).join(name);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    parse(&text).unwrap_or_else(|error| panic!("{name} is not JSON the harness reads: {error}"))
}

/// The cases of a vector file, in the order the file lists them. A file without a `cases` array
/// has none.
fn cases_of(file: &JsonValue) -> Vec<&JsonValue> {
    match file.get("cases") {
        Some(JsonValue::Array(cases)) => cases.iter().collect(),
        _ => Vec::new(),
    }
}

fn case_text<'a>(case: &'a JsonValue, name: &str) -> &'a str {
    match case.get(name) {
        Some(JsonValue::Str(text)) => text,
        _ => panic!("a vector case has no string `{name}`"),
    }
}

/// Runs every case of one file that this PR handles and checks each against its committed outputs.
/// A pending case is counted and not run. It returns how many ran and how many are pending.
fn check_file(name: &str) -> (usize, usize) {
    let file = load(name);
    assert!(
        file.get("cases").is_some(),
        "{name} has no `cases` array to check"
    );
    let cases = cases_of(&file);
    let total = cases.len();
    let mut ran = 0;
    let mut pending = 0;
    for case in cases {
        let op = case_text(case, "op");
        if PENDING_OPS.contains(&op) {
            pending += 1;
            continue;
        }
        let case_name = case_text(case, "name");
        let inputs = input(case, "inputs");
        assert!(
            !has_reference(inputs),
            "{name}: case `{case_name}` uses a log or repeat reference, and PR 1 does not expand those"
        );
        let expected = input(case, "outputs");
        let actual = run_case(op, inputs);
        assert!(
            same_json(&actual, expected),
            "{name}: case `{case_name}` (op `{op}`) differs from its committed outputs\n  expected {}\n  actual   {}",
            show(expected),
            show(&actual)
        );
        ran += 1;
    }
    eprintln!("{name}: {total} cases, {ran} ran and matched, {pending} pending for #1355 PR 2");
    (ran, pending)
}

/// One vector file's test. `handled` says the file holds PR 1 cases, which must run; a file of
/// only PR 2 ops must run none. A fixture file has no cases and is only read.
fn run_file(name: &str, handled: bool) {
    if FIXTURE_FILES.contains(&name) {
        assert!(
            load(name).get("cases").is_none(),
            "{name} is a fixture, and it holds no cases"
        );
        eprintln!("{name}: a fixture for PR 2's ops, with no cases");
        return;
    }
    let (ran, _) = check_file(name);
    if handled {
        assert!(ran > 0, "{name} holds PR 1 cases, and none of them ran");
    } else {
        assert_eq!(
            ran, 0,
            "{name} holds only PR 2 ops, but {ran} of its cases ran"
        );
    }
}

/// Every top-level vector file, in name order, read in place. `scenarios/` is a directory, so it
/// is not one of them.
fn top_level_files() -> Vec<(String, JsonValue)> {
    let mut names: Vec<String> = std::fs::read_dir(VECTORS)
        .unwrap_or_else(|error| panic!("cannot list {VECTORS}: {error}"))
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_file())
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "json"))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect();
    names.sort();
    names
        .into_iter()
        .map(|name| {
            let file = load(&name);
            (name, file)
        })
        .collect()
}

/// The ops a vector file names that neither list covers, and the files that have no `cases` and
/// are not fixtures.
fn unlisted_ops(files: &[(String, JsonValue)]) -> Vec<String> {
    let mut unlisted = Vec::new();
    for (name, file) in files {
        if file.get("cases").is_none() {
            if !FIXTURE_FILES.contains(&name.as_str()) {
                unlisted.push(format!(
                    "{name}: no `cases` array, and it is not a known fixture"
                ));
            }
            continue;
        }
        for case in cases_of(file) {
            let op = case_text(case, "op");
            if !HANDLED_OPS.contains(&op) && !PENDING_OPS.contains(&op) {
                unlisted.push(format!("{name}: `{op}` in `{}`", case_text(case, "name")));
            }
        }
    }
    unlisted
}

/// Every op named by a case in any of the files.
fn ops_seen(files: &[(String, JsonValue)]) -> Vec<String> {
    files
        .iter()
        .flat_map(|(_, file)| cases_of(file))
        .map(|case| case_text(case, "op").to_string())
        .collect()
}

// One test per top-level vector file. The PR 1 files must run their handled cases; the files of
// only PR 2 ops must run none, and their cases wait for PR 2.
#[test]
fn bundle_vectors() {
    run_file("bundle.json", true);
}

#[test]
fn cause_vectors() {
    run_file("cause.json", false);
}

#[test]
fn change_vectors() {
    run_file("change.json", true);
}

#[test]
fn currencies_vectors() {
    run_file("currencies.json", false);
}

#[test]
fn deletion_vectors() {
    run_file("deletion.json", false);
}

#[test]
fn envelope_vectors() {
    run_file("envelope.json", true);
}

#[test]
fn hold_vectors() {
    run_file("hold.json", false);
}

#[test]
fn jcs_vectors() {
    run_file("jcs.json", true);
}

#[test]
fn labels_vectors() {
    run_file("labels.json", true);
}

#[test]
fn ledger_vectors() {
    run_file("ledger.json", false);
}

#[test]
fn log_fixture_vectors() {
    run_file("log-fixtures.json", false);
}

#[test]
fn log_vectors() {
    run_file("log.json", false);
}

#[test]
fn merge_vectors() {
    run_file("merge.json", false);
}

#[test]
fn negative_vectors() {
    run_file("negative.json", true);
}

#[test]
fn password_vectors() {
    run_file("password.json", true);
}

#[test]
fn record_vectors() {
    run_file("record.json", true);
}

#[test]
fn recovery_key_vectors() {
    run_file("recovery-key.json", true);
}

#[test]
fn recovery_wrap_vectors() {
    run_file("recovery-wrap.json", true);
}

#[test]
fn signature_vectors() {
    run_file("signatures.json", true);
}

#[test]
fn validity_vectors() {
    run_file("validity.json", false);
}

#[test]
fn wire_vectors() {
    run_file("wire.json", false);
}

/// Every top-level file with `cases` runs, not only the files named by a test above, so a new
/// vector file cannot be skipped silently (OpenJot ADR 0024, decision 2).
#[test]
fn every_vector_file_with_cases_runs() {
    let files = top_level_files();
    assert!(!files.is_empty(), "no top-level vector file was read");
    for (name, file) in &files {
        if file.get("cases").is_some() {
            check_file(name);
        }
    }
}

#[test]
fn guard_every_op_in_the_vectors_is_handled_or_pending() {
    assert_eq!(HANDLED_OPS.len(), 25, "PR 1 handles 25 ops");
    assert_eq!(PENDING_OPS.len(), 21, "PR 2 ports 21 ops");
    let files = top_level_files();
    assert!(!files.is_empty(), "no top-level vector file was read");
    let unlisted = unlisted_ops(&files);
    assert!(
        unlisted.is_empty(),
        "these name an op this PR neither handles nor leaves pending: {unlisted:#?}"
    );
    for op in HANDLED_OPS {
        assert!(
            !PENDING_OPS.contains(op),
            "`{op}` is listed as both handled and pending"
        );
    }
    let seen = ops_seen(&files);
    for op in HANDLED_OPS.iter().chain(PENDING_OPS.iter()) {
        assert!(
            seen.iter().any(|seen_op| seen_op == *op),
            "`{op}` appears in no top-level vector: a stale entry"
        );
    }
}

#[test]
fn guard_reports_an_op_listed_nowhere() {
    let fake = JsonValue::Object(vec![(
        "cases".to_string(),
        JsonValue::Array(vec![object(vec![
            ("name", JsonValue::Str("a made-up case".to_string())),
            ("op", JsonValue::Str("fake-op".to_string())),
        ])]),
    )]);
    let unlisted = unlisted_ops(&[("fake.json".to_string(), fake)]);
    assert_eq!(unlisted.len(), 1, "{unlisted:?}");
    assert!(unlisted[0].contains("fake-op"), "{unlisted:?}");
    let stray = JsonValue::Object(vec![(
        "note".to_string(),
        JsonValue::Str("no cases".to_string()),
    )]);
    let unlisted = unlisted_ops(&[("stray.json".to_string(), stray)]);
    assert_eq!(
        unlisted.len(),
        1,
        "a file with no cases that is not a fixture is reported: {unlisted:?}"
    );
}

#[test]
fn the_reader_reads_numbers_escapes_and_repeated_keys_as_javascript_does() {
    let value = parse(r#"{"a":"\ud800","a":1,"b":[1.0,-0,1e2]}"#).unwrap();
    assert_eq!(
        show(value.get("a").unwrap()),
        "1",
        "the last of a repeated key wins"
    );
    assert_eq!(show(value.get("b").unwrap()), "[1,0,100]");
    assert_eq!(show(&parse(r#""\ud800""#).unwrap()), "<a lone surrogate>");
    assert_eq!(show(&parse(r#""😀""#).unwrap()), format!("{:?}", "😀"));
    assert_eq!(show(&parse(r#""é\n""#).unwrap()), format!("{:?}", "é\n"));
    assert_eq!(show(&parse("[]").unwrap()), "[]");
    assert_eq!(show(&parse("{}").unwrap()), "{}");
    assert_eq!(show(&parse("null").unwrap()), "null");
    assert_eq!(show(&parse("false").unwrap()), "false");
    assert!(parse("[1,]").is_err());
    assert!(parse("{\"a\" 1}").is_err());
    assert!(parse("1 2").is_err());
    assert!(parse("tru").is_err());
}

#[test]
fn a_reference_is_found_anywhere_in_a_case_input() {
    let plain = parse(r#"{"fields":{"name":["Cash",1]}}"#).unwrap();
    assert!(!has_reference(&plain));
    let nested = parse(r#"{"entries":[{"log":"valid"}]}"#).unwrap();
    assert!(has_reference(&nested));
    let repeated = parse(r#"{"repeat":"x","count":3}"#).unwrap();
    assert!(has_reference(&repeated));
}
