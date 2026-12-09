//! The vector harness (OpenJot ADR 0024, decision 2). It reads the committed vector files of
//! `packages/sync-core/vectors/` in place, runs each case's op through this crate's core, and checks
//! that the derived outputs equal the committed ones.
//!
//! [`run_case`] mirrors `runCase(op, inputs)` in `packages/sync-core/scripts/vectors/ops.ts`: an op
//! that fails with a `SyncError` returns `{error: code}`, as the TypeScript op does. The guard test
//! fails on any op in a top-level vector file that neither [`HANDLED_OPS`] nor [`PENDING_OPS`]
//! lists.
//!
//! Two things differ from a plain `serde_json` read. A vector may hold a lone surrogate (`jcs.json`
//! and `wire.json` do), which `serde_json` refuses, so this module has its own reader, and a value
//! is held as [`JsonValue`]. And the signature op records noble's ZIP-215 verdict beside the strict
//! one, which [`zip215_accepts`] reproduces with curve25519-dalek.
//!
//! The file is also built for the `sync-oracle` bin (`sync-harness`), which uses [`run_case`] and [`parse`]
//! only. The replay tests use the other helpers, so in that build they are dead code by design.

#![cfg_attr(not(test), allow(dead_code))]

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
use super::cause::{CauseClaim, CauseMark, check_cause};
use super::change::{Cause, ChangeFields, change_message, sign_change, verify_change};
use super::clock::{Receive, parse_clock, receive, tick};
use super::convert::{account_index_of, record_of, text_member};
use super::deletion::{
    DeletionCheck, DeletionNotice, check_deletion_notice, deletion_message, sign_deletion_notice,
};
use super::ed25519::{ed25519_public_key, verify, x25519_public_key};
use super::envelope::{envelope_info, key_commit, open_envelope, seal_envelope};
use super::errors::{SyncError, SyncErrorCode};
use super::hold::{Incoming, PullState, should_hold};
use super::hpke::hpke_open;
use super::identity::{make_identity, open_identity, seal_identity};
use super::jcs::{JsonObject, JsonValue, canonicalize, js_number, number, object, safe_natural};
use super::json_read::read_json;
use super::labels::label;
use super::ledger::AccountIndex;
use super::ledger_account::validate_account;
use super::ledger_problem::{Problem, Validation};
use super::ledger_validate::validate_transaction;
use super::log_entry::entry_hash;
use super::log_replay::{Remembered, ReplayFailure, ReplayOptions, replay_log};
use super::log_shape::entry_shape;
use super::log_state::LogState;
use super::merge::{merge_records, record_json, set_field};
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
use super::shape::shape_of;
use super::state_hash::state_hash;
use super::suite::open;
use super::validity::{ChangeClaim, check_change};
use super::wire_deletion::validate_deletion;
use super::wire_fields::WireFailure;
use super::wire_log::validate_log_append;
use super::wire_pull::validate_pull;
use super::wire_pull_response::validate_pull_response;
use super::wire_push::validate_push;
use super::wraps::{
    Wrap, unwrap_ark_with_emergency_kit, unwrap_ark_with_recovery_key, wrap_ark_with_emergency_kit,
    wrap_ark_with_recovery_key,
};

/// The committed vectors, read in place. This file is `apps/openjot/src-tauri/src/sync/core/`.
pub(crate) const VECTORS: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../../packages/sync-core/vectors/"
);

/// The ops the vectors name (#1355). Each one's cases are run and checked against the committed
/// outputs.
const HANDLED_OPS: &[&str] = &[
    "json-read",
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
    "clock-tick",
    "clock-receive",
    "clock-parse",
    "merge-records",
    "set-field",
    "state-hash",
    "cause-check",
    "deletion-sign",
    "deletion-check",
    "deletion-wire",
    "should-hold",
    "ledger-shape",
    "ledger-transaction",
    "ledger-account",
    "log-trace",
    "log-replay",
    "validity-check",
    "wire-push",
    "wire-pull",
    "wire-pull-response",
    "wire-log-append",
];

/// The ops the sync-core vectors name that this crate does not run yet: the invite, join request,
/// invite link, author and sharing record ops of ADR 0010 (decisions 1 to 6). Their cases are read
/// and skipped until the Rust mirror of an op lands; the mirror then moves that op to
/// [`HANDLED_OPS`]. [`pending_ops_are_named_and_not_handled`] keeps this list honest. The differential
/// oracle answers `{unmirrored}` for these ops (see `oracle::answer`), so they are not compared.
pub const PENDING_OPS: &[&str] = &[
    "invite-id",
    "join-request-make",
    "join-request-check",
    "invite-link-format",
    "invite-link-parse",
    "wire-invite-create",
    "wire-join-request",
    "wire-invites-response",
    "wire-join-status",
    "log-author",
    "share-record",
];

/// The top-level files that hold data for the ops rather than cases: the currency table and the log
/// fixtures that the reference expansion resolves.
const FIXTURE_FILES: &[&str] = &["currencies.json", "log-fixtures.json"];

// ---------------------------------------------------------------------------------------------
// The reader: a vector file's JSON, as JavaScript's `JSON.parse` reads it.
// ---------------------------------------------------------------------------------------------

/// Parses a JSON document. It reads numbers as JavaScript does (through an `f64`, so `1e2` is the
/// integer 100), keeps the last value of a repeated key, and reads a string whose escapes form a
/// lone surrogate as [`JsonValue::IllFormed`], with its UTF-16 code units.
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
            Some(b'"') => {
                let units = self.text_units()?;
                Ok(match String::from_utf16(&units) {
                    Ok(text) => JsonValue::Str(text),
                    Err(_) => JsonValue::IllFormed(units),
                })
            }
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

    /// A string's UTF-16 code units, as JavaScript holds them, lone surrogates included.
    fn text_units(&mut self) -> Result<Vec<u16>, String> {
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
        Ok(units)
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
            let key = String::from_utf16(&self.text_units()?)
                .map_err(|_| "a key with a lone surrogate is not supported".to_string())?;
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
        (JsonValue::Null, JsonValue::Null) => true,
        (JsonValue::IllFormed(a), JsonValue::IllFormed(b)) => a == b,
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
        JsonValue::IllFormed(_) => "<a lone surrogate>".to_string(),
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
        "json-read" => json_read_op(inputs),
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
        "clock-parse" => clock_parse_op(inputs),
        "clock-tick" => clock_tick_op(inputs),
        "clock-receive" => clock_receive_op(inputs),
        "merge-records" => merge_records_op(inputs),
        "set-field" => set_field_op(inputs),
        "state-hash" => state_hash_op(inputs),
        "should-hold" => should_hold_op(inputs),
        "ledger-transaction" => ledger_transaction_op(inputs),
        "ledger-account" => ledger_account_op(inputs),
        "ledger-shape" => ledger_shape_op(inputs),
        "log-replay" => log_replay_op(inputs),
        "log-trace" => log_trace_op(inputs),
        "validity-check" => validity_check_op(inputs),
        "cause-check" => cause_check_op(inputs),
        "wire-push" => wire_push_op(inputs),
        "wire-pull" => wire_pull_op(inputs),
        "wire-pull-response" => wire_pull_response_op(inputs),
        "wire-log-append" => wire_log_append_op(inputs),
        "deletion-sign" => deletion_sign_op(inputs),
        "deletion-check" => deletion_check_op(inputs),
        "deletion-wire" => deletion_wire_op(inputs),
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

/// The refusal of an input the op cannot read: a missing input, or one of the wrong type. The TypeScript helpers
/// throw a plain `Error` here, which the fuzz's typed oracle refuses, so no mutant reaches this path. The harness
/// answers `invalid-input` rather than panic, so the oracle is total over any JSON input.
fn malformed(name: &str, expected: &str) -> SyncError {
    SyncError::new(
        SyncErrorCode::InvalidInput,
        format!("the input `{name}` must be {expected}"),
    )
}

/// A named input. A missing input is `invalid-input`.
fn input<'a>(inputs: &'a JsonValue, name: &str) -> Result<&'a JsonValue, SyncError> {
    inputs.get(name).ok_or_else(|| malformed(name, "present"))
}

/// A named text input. A lone surrogate is not text a UTF-8 op can read, so it is `invalid-input` here; an op
/// whose TypeScript code reads such a string some other way says so where it reads the input.
fn text<'a>(inputs: &'a JsonValue, name: &str) -> Result<&'a str, SyncError> {
    match input(inputs, name)? {
        JsonValue::Str(text) => Ok(text),
        _ => Err(malformed(name, "a string")),
    }
}

/// A named text input that a clock or a key decoder reads as TypeScript does. TypeScript reads a lone surrogate as an
/// ordinary character, which no clock or alphabet accepts, and it counts one UTF-16 code unit. So each lone surrogate
/// becomes U+FFFD: one code unit for one code unit, refused in the same place. Use it only where TypeScript does not
/// refuse a lone surrogate before it reads the string.
fn text_units<'a>(inputs: &'a JsonValue, name: &str) -> Result<std::borrow::Cow<'a, str>, SyncError> {
    match input(inputs, name)? {
        JsonValue::Str(text) => Ok(std::borrow::Cow::Borrowed(text)),
        JsonValue::IllFormed(units) => {
            Ok(std::borrow::Cow::Owned(String::from_utf16_lossy(units)))
        }
        _ => Err(malformed(name, "a string")),
    }
}

/// A named hexadecimal input. Bad hex is an `invalid-input` error, as `fromHex` throws it.
fn hex(inputs: &JsonValue, name: &str) -> Result<Vec<u8>, SyncError> {
    from_hex(text(inputs, name)?)
}

/// A named integer input. A number that is not an integer is `invalid-input`.
fn int(inputs: &JsonValue, name: &str) -> Result<i64, SyncError> {
    match input(inputs, name)? {
        JsonValue::Int(value) => Ok(*value),
        _ => Err(malformed(name, "an integer")),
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
    FixedRandom::from_hex(text(inputs, "random")?)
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

/// The members of a JSON object input, as a record's fields. A non-object is `invalid-input`.
fn members(value: &JsonValue) -> Result<JsonObject, SyncError> {
    match value {
        JsonValue::Object(members) => Ok(members.clone()),
        _ => Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            "a record's fields must be a JSON object",
        )),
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
        let author = text(inputs, "author")?.to_string();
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
    let label_text = label(text(inputs, "name")?)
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

/// `json-read`: the value a text reads as under the one JSON reading rule (ADR 0010, decision 1), or its refusal.
fn json_read_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    one("value", read_json(text(inputs, "text")?)?)
}

fn blind_id_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let index_key = hex(inputs, "indexKey")?;
    let blind = blind_id(&index_key, text(inputs, "type")?, text(inputs, "id")?)?;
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
        text(inputs, "password")?,
        &hex(inputs, "salt")?,
        &params(inputs)?,
    )?;
    one("keyHex", hex_out(&key))
}

fn password_wrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let wrap = wrap_ark_with_password_unchecked(
        &hex(inputs, "ark")?,
        text(inputs, "password")?,
        text(inputs, "accountId")?,
        &params(inputs)?,
        &mut random,
    )?;
    assert_used(&random);
    Ok(wrap_out(&Wrap::Password(wrap)))
}

fn password_open_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = open_password_wrap(
        input(inputs, "wrap")?,
        text(inputs, "password")?,
        text(inputs, "accountId")?,
        &params(inputs)?,
    )?;
    one("arkHex", hex_out(&ark))
}

fn password_unwrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = unwrap_ark_with_password(
        input(inputs, "wrap")?,
        text(inputs, "password")?,
        text(inputs, "accountId")?,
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
        hex_out(&decode_recovery_key(&text_units(inputs, "text")?)?),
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
    let ark = unwrap_ark_with_recovery_key(input(inputs, "wrap")?, &hex(inputs, "recoveryKey")?)?;
    one("arkHex", hex_out(&ark))
}

fn emergency_wrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let wrap = wrap_ark_with_emergency_kit(
        &hex(inputs, "ark")?,
        &hex(inputs, "kitKey")?,
        text(inputs, "kitId")?,
        &mut random,
    )?;
    assert_used(&random);
    Ok(wrap_out(&Wrap::Emergency(wrap)))
}

fn emergency_unwrap_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let ark = unwrap_ark_with_emergency_kit(input(inputs, "wrap")?, &hex(inputs, "kitKey")?)?;
    one("arkHex", hex_out(&ark))
}

/// The bundle op: an identity, the three wraps, the signed bundle, and every check of it. The draws
/// happen in `ops-bundle.ts`'s order, and the stream must be used up.
fn bundle_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let account_id = text(inputs, "accountId")?;
    let ark = hex(inputs, "ark")?;
    let password = text(inputs, "password")?;
    let recovery_key = hex(inputs, "recoveryKey")?;
    let kit_key = hex(inputs, "kitKey")?;
    let kit_id = text(inputs, "kitId")?;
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
        input(inputs, "signed")?,
        &BundleExpectation {
            trusted_signing_key: &trusted,
            account_id: text(inputs, "accountId")?,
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
    let record_type = text(inputs, "type")?;
    let id = text(inputs, "id")?;
    let fields = members(input(inputs, "fields")?)?;
    let device = text(inputs, "device")?;
    let seed = hex(inputs, "authorSeed")?;
    let author = text(inputs, "author")?;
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
    let recipient_id = text(inputs, "recipientId")?;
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
        text(inputs, "recipientId")?,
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

// ---------------------------------------------------------------------------------------------
// The ops PR 2 ports: the clock, the field merge, the hold, the ledger, the membership log, the
// cause and change checks, the wire validators and the deletion notice (`ops-merge.ts` through
// `ops-deletion.ts`). A malformed record or clock is `invalid-input`, as the core refuses it.
// ---------------------------------------------------------------------------------------------

/// A named input that holds a JavaScript number. A missing or non-number input is `invalid-input`.
fn float(inputs: &JsonValue, name: &str) -> Result<f64, SyncError> {
    js_number(input(inputs, name)?).ok_or_else(|| malformed(name, "a number"))
}

/// A count or a clock part as a JSON integer. Every value here is far below 2^53, so it is exact.
fn int_value(value: u64) -> JsonValue {
    JsonValue::Int(i64::try_from(value).unwrap_or(i64::MAX))
}

/// A wire verdict as the wire vectors record it: `{valid: true}`, or the code and field of the first
/// problem.
fn wire_outcome<T>(result: Result<T, WireFailure>) -> JsonValue {
    match result {
        Ok(_) => object(vec![("valid", JsonValue::Bool(true))]),
        Err(failure) => object(vec![
            ("valid", JsonValue::Bool(false)),
            ("code", JsonValue::Str(failure.code.as_str().to_string())),
            ("field", JsonValue::Str(failure.field.to_string())),
        ]),
    }
}

fn clock_parse_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let JsonValue::Str(clock) = input(inputs, "clock")? else {
        return Err(SyncError::new(
            SyncErrorCode::InvalidClock,
            "a clock is text",
        ));
    };
    let parts = parse_clock(clock)?;
    Ok(object(vec![
        ("ms", int_value(parts.ms)),
        ("counter", int_value(parts.counter)),
        ("device", JsonValue::Str(parts.device)),
    ]))
}

fn clock_tick_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let clock = tick(&text_units(inputs, "local")?, float(inputs, "nowMs")?)?;
    Ok(object(vec![("clock", JsonValue::Str(clock))]))
}

fn clock_receive_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let local = text_units(inputs, "local")?;
    let remote = text_units(inputs, "remote")?;
    let received = receive(&local, &remote, float(inputs, "nowMs")?)?;
    Ok(match received {
        Receive::Accepted { local } => object(vec![
            ("accepted", JsonValue::Bool(true)),
            ("local", JsonValue::Str(local)),
        ]),
        Receive::Refused { reason } => object(vec![
            ("accepted", JsonValue::Bool(false)),
            ("reason", JsonValue::Str(reason.as_str().to_string())),
        ]),
    })
}

fn merge_records_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let a = record_of(input(inputs, "a")?)?;
    let b = record_of(input(inputs, "b")?)?;
    let merged = merge_records(&a, &b)?;
    Ok(object(vec![
        ("state", record_json(&merged.state)),
        (
            "conflicts",
            JsonValue::Array(merged.conflicts.into_iter().map(JsonValue::Str).collect()),
        ),
    ]))
}

fn set_field_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let state = record_of(input(inputs, "state")?)?;
    // `setField` reads its clock with `parseClock`, which refuses anything that is not text.
    let JsonValue::Str(clock) = input(inputs, "clock")? else {
        return Err(SyncError::new(
            SyncErrorCode::InvalidClock,
            "a clock is text",
        ));
    };
    let next = set_field(
        &state,
        text(inputs, "name")?,
        input(inputs, "value")?.clone(),
        clock,
    )?;
    Ok(object(vec![("state", record_json(&next))]))
}

fn state_hash_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let JsonValue::Array(records) = input(inputs, "records")? else {
        return Err(malformed("records", "a list"));
    };
    // `stateHash` checks the shape, the fields and the duplicates of every record, then canonicalises the kept
    // records, and canonicalisation refuses a lone surrogate. The core cannot hold one, so the checks run on the
    // records with each lone surrogate as U+FFFD (one code unit, refused the same way), and the refusal follows.
    let lossy = records.iter().map(lossy_value).collect::<Vec<_>>();
    let parsed = lossy
        .iter()
        .map(state_record_of)
        .collect::<Result<Vec<_>, _>>()?;
    let hash = state_hash(&parsed)?;
    if records
        .iter()
        .any(|record| kept_record(record) && holds_lone_surrogate(record))
    {
        return Err(SyncError::new(
            SyncErrorCode::InvalidJsonValue,
            "a lone surrogate is not canonical JSON",
        ));
    }
    Ok(object(vec![("hashHex", JsonValue::Str(to_hex(&hash)))]))
}

/// A record as `stateHash` sees it. A kept record is read in full. A `sync.` record is only checked for its text
/// type and id (`isRecordShape`), since `stateHash` filters it out before it checks any field; it is read with no
/// fields, which the hash does not use.
fn state_record_of(value: &JsonValue) -> Result<super::merge::RecordState, SyncError> {
    if kept_record(value) {
        return record_of(value);
    }
    let shape = || {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "a state is a list of records with a text type and id",
        )
    };
    let record_type = text_member(value, "type").ok_or_else(shape)?;
    let id = text_member(value, "id").ok_or_else(shape)?;
    Ok(super::merge::RecordState {
        record_type,
        id,
        fields: std::collections::BTreeMap::new(),
    })
}

/// Whether `stateHash` keeps a record: every record whose type does not start with `sync.`. The prefix is read in
/// UTF-16 code units, as TypeScript reads it, so a type with a lone surrogate after `sync.` is still a sync record.
/// A record that is not an object, or has no text type, is kept here and refused by the shape check that runs first.
fn kept_record(record: &JsonValue) -> bool {
    let sync_prefix: Vec<u16> = "sync.".encode_utf16().collect();
    let is_sync = match record.get("type") {
        Some(JsonValue::Str(record_type)) => record_type.starts_with("sync."),
        Some(JsonValue::IllFormed(units)) => units.starts_with(&sync_prefix),
        _ => false,
    };
    !is_sync
}

/// Whether a value holds a lone surrogate, in a string or a member name, anywhere inside it.
fn holds_lone_surrogate(value: &JsonValue) -> bool {
    match value {
        JsonValue::IllFormed(_) => true,
        JsonValue::Array(items) => items.iter().any(holds_lone_surrogate),
        JsonValue::Object(members) => members.iter().any(|(_, item)| holds_lone_surrogate(item)),
        _ => false,
    }
}

/// A value with each lone surrogate as U+FFFD: the same length, so every length and character check answers as
/// it does for the lone surrogate.
fn lossy_value(value: &JsonValue) -> JsonValue {
    match value {
        JsonValue::IllFormed(units) => JsonValue::Str(String::from_utf16_lossy(units)),
        JsonValue::Array(items) => JsonValue::Array(items.iter().map(lossy_value).collect()),
        JsonValue::Object(members) => JsonValue::Object(
            members
                .iter()
                .map(|(name, item)| (name.clone(), lossy_value(item)))
                .collect(),
        ),
        other => other.clone(),
    }
}

fn should_hold_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let JsonValue::Array(runs) = input(inputs, "runs")? else {
        return Err(malformed("runs", "a list"));
    };
    // A run is `count` identical changes (`expand` in `ops-hold.ts`); a `cause` is set only when the
    // run gives one, so an absent cause stays absent.
    let mut incoming = Vec::new();
    for run in runs {
        let copies = copies_of(run);
        let author = run.get("author").cloned().unwrap_or(JsonValue::Null);
        let kind = run.get("kind").cloned().unwrap_or(JsonValue::Null);
        let cause = run.get("cause").cloned();
        incoming.extend((0..copies).map(|_| Incoming {
            author: author.clone(),
            kind: kind.clone(),
            cause: cause.clone(),
        }));
    }
    let pull = PullState {
        held_record_count: float(inputs, "heldRecordCount")?,
        incoming,
        first_pull: matches!(inputs.get("firstPull"), Some(JsonValue::Bool(true))),
    };
    Ok(object(vec![(
        "authors",
        JsonValue::Array(should_hold(&pull)?),
    )]))
}

/// The account index a ledger case gives, or `None` when it gives none.
fn accounts_of(inputs: &JsonValue) -> Option<AccountIndex> {
    inputs.get("accounts").map(account_index_of)
}

/// A ledger verdict as the ledger vectors record it: `{ok: true}`, or the problems in order.
fn validation_json(validation: Validation) -> JsonValue {
    match validation {
        Ok(()) => object(vec![("ok", JsonValue::Bool(true))]),
        Err(problems) => object(vec![
            ("ok", JsonValue::Bool(false)),
            (
                "problems",
                JsonValue::Array(problems.iter().map(problem_json).collect()),
            ),
        ]),
    }
}

fn problem_json(problem: &Problem) -> JsonValue {
    let mut members = vec![("code", JsonValue::Str(problem.code.as_str().to_string()))];
    if let Some(field) = problem.field {
        members.push(("field", JsonValue::Str(field.to_string())));
    }
    if let Some(leg) = problem.leg {
        members.push(("leg", int_value(leg as u64)));
    }
    object(members)
}

fn ledger_transaction_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let accounts = accounts_of(inputs);
    let verdict = validate_transaction(input(inputs, "values")?, accounts.as_ref())?;
    Ok(validation_json(verdict))
}

fn ledger_account_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(validation_json(validate_account(input(inputs, "values")?)))
}

fn ledger_shape_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let JsonValue::Array(legs) = input(inputs, "legs")? else {
        return Err(malformed("legs", "a list"));
    };
    let accounts = accounts_of(inputs).unwrap_or_default();
    let shape = shape_of(legs, &accounts);
    Ok(object(vec![(
        "shape",
        JsonValue::Str(shape.as_str().to_string()),
    )]))
}

/// The entries a log case gives, which must be a list.
fn entries_of(inputs: &JsonValue) -> Result<&[JsonValue], SyncError> {
    match input(inputs, "entries")? {
        JsonValue::Array(entries) => Ok(entries.as_slice()),
        _ => Err(malformed("entries", "a list")),
    }
}

/// The copies of one hold run: `Array.from({length: count})` reads its count as a length, so a missing count is no
/// copies and a fraction rounds down. `holdSized` admits only a count from 0 to the hold limit.
fn copies_of(run: &JsonValue) -> usize {
    match run.get("count") {
        Some(JsonValue::Int(count)) => usize::try_from(*count).unwrap_or(0),
        Some(JsonValue::Float(count)) if count.is_finite() && *count >= 0.0 => count.floor() as usize,
        _ => 0,
    }
}

/// The space of the first entry, or the empty text when there is none (`entries[0]?.space_id ?? ""`).
fn first_space(entries: &[JsonValue]) -> String {
    match entries.first().and_then(|entry| entry.get("space_id")) {
        Some(JsonValue::Str(space_id)) => space_id.clone(),
        _ => String::new(),
    }
}

/// The remembered head a replay checks, or `None` when the case gives none.
fn remembered_of(inputs: &JsonValue) -> Option<Remembered> {
    let remembered = inputs.get("remembered")?;
    Some(Remembered {
        n: js_number(remembered.get("n")?)?,
        head: text_member(remembered, "head")?,
    })
}

/// A replayed state as the log vectors show it: its count, epoch, owner and head, each member's role by
/// account, and the leavers awaiting a rotation.
fn summary_json(state: &LogState) -> JsonValue {
    object(vec![
        ("n", JsonValue::Int(state.n)),
        ("epoch", JsonValue::Int(state.epoch)),
        ("owner", JsonValue::Str(state.owner.clone())),
        ("head", JsonValue::Str(state.head.clone())),
        (
            "members",
            JsonValue::Object(
                state
                    .members
                    .iter()
                    .map(|member| {
                        (
                            member.account_id.clone(),
                            JsonValue::Str(member.role.as_str().to_string()),
                        )
                    })
                    .collect(),
            ),
        ),
        (
            "rotationPending",
            JsonValue::Array(
                state
                    .rotation_pending
                    .iter()
                    .map(|account| JsonValue::Str(account.clone()))
                    .collect(),
            ),
        ),
    ])
}

/// A replay as the log-replay vector records it: `{ok: true, state}`, or `{ok: false, at, problem}`.
fn replay_json(result: Result<LogState, ReplayFailure>) -> JsonValue {
    match result {
        Ok(state) => object(vec![
            ("ok", JsonValue::Bool(true)),
            ("state", summary_json(&state)),
        ]),
        Err(failure) => object(vec![
            ("ok", JsonValue::Bool(false)),
            ("at", number(failure.at)),
            (
                "problem",
                JsonValue::Str(failure.problem.as_str().to_string()),
            ),
        ]),
    }
}

fn log_replay_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let entries = entries_of(inputs)?;
    let space_id = match inputs.get("spaceId") {
        Some(JsonValue::Str(space_id)) => space_id.clone(),
        _ => first_space(entries),
    };
    let options = ReplayOptions {
        space_id,
        remembered: remembered_of(inputs),
    };
    Ok(replay_json(replay_log(entries, &options)))
}

/// The state after each prefix of the log, or the problem that prefix meets.
fn log_trace_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let entries = entries_of(inputs)?;
    let space_id = first_space(entries);
    let states: Vec<JsonValue> = (1..=entries.len())
        .map(|length| {
            let options = ReplayOptions {
                space_id: space_id.clone(),
                remembered: None,
            };
            match replay_log(&entries[..length], &options) {
                Ok(state) => summary_json(&state),
                Err(failure) => object(vec![(
                    "problem",
                    JsonValue::Str(failure.problem.as_str().to_string()),
                )]),
            }
        })
        .collect();
    Ok(object(vec![("states", JsonValue::Array(states))]))
}

/// The change check. The device has seen every head of its own log, so the known heads are the entries'
/// hashes. A log that does not replay is `{error: problem}`.
fn validity_check_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let entries = entries_of(inputs)?;
    let options = ReplayOptions {
        space_id: first_space(entries),
        remembered: None,
    };
    let state = match replay_log(entries, &options) {
        Ok(state) => state,
        Err(failure) => {
            return Ok(object(vec![(
                "error",
                JsonValue::Str(failure.problem.as_str().to_string()),
            )]));
        }
    };
    let claim = ChangeClaim {
        author: text(inputs, "author")?.to_string(),
        log_head: text(inputs, "logHead")?.to_string(),
        verified: matches!(inputs.get("verified"), Some(JsonValue::Bool(true))),
    };
    let mut known_heads = Vec::with_capacity(entries.len());
    for entry in entries {
        let parsed = entry_shape(entry).ok_or(SyncError::new(
            SyncErrorCode::InvalidInput,
            "a replayed entry has the entry shape",
        ))?;
        known_heads.push(to_hex(&entry_hash(&parsed)?));
    }
    let validity = check_change(&claim, &state, &known_heads)?;
    Ok(object(vec![
        ("valid", JsonValue::Bool(validity.valid)),
        (
            "warnings",
            JsonValue::Array(
                validity
                    .warnings
                    .iter()
                    .map(|warning| JsonValue::Str(warning.to_string()))
                    .collect(),
            ),
        ),
    ]))
}

fn cause_check_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let cause = match inputs.get("cause") {
        Some(JsonValue::Str(word)) if word == "restore" => CauseMark::Restore,
        Some(value) => js_number(value).map_or(CauseMark::Other, CauseMark::Entry),
        None => CauseMark::Other,
    };
    let claim = CauseClaim {
        cause,
        pusher: text(inputs, "pusher")?.to_string(),
        previous_author: text(inputs, "previousAuthor")?.to_string(),
        previous_head_n: inputs.get("previousHeadN").and_then(js_number),
        new_head_n: inputs.get("newHeadN").and_then(js_number),
    };
    Ok(object(vec![(
        "valid",
        JsonValue::Bool(check_cause(&claim, entries_of(inputs)?)),
    )]))
}

fn wire_push_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_outcome(validate_push(inputs)))
}

fn wire_pull_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_outcome(validate_pull(inputs)))
}

fn wire_pull_response_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_outcome(validate_pull_response(inputs)))
}

fn wire_log_append_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_outcome(validate_log_append(inputs)))
}

fn notice_json(notice: &DeletionNotice) -> JsonValue {
    object(vec![
        ("space_id", JsonValue::Str(notice.space_id.clone())),
        ("log_head", JsonValue::Str(notice.log_head.clone())),
        ("signature", JsonValue::Str(notice.signature.clone())),
    ])
}

fn deletion_sign_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let space_id = hex(inputs, "spaceId")?;
    let log_head = hex(inputs, "logHead")?;
    let seed = hex(inputs, "seed")?;
    let message = deletion_message(&space_id, &log_head)?;
    let notice = sign_deletion_notice(&space_id, &log_head, &seed)?;
    Ok(object(vec![
        ("messageHex", JsonValue::Str(to_hex(&message))),
        ("notice", notice_json(&notice)),
    ]))
}

/// The deletion check. Its outcome is `{ok: true}`, or `{ok: false, problem, replay?}`.
fn deletion_check_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let entries = match inputs.get("entries") {
        Some(JsonValue::Array(entries)) => Some(entries.as_slice()),
        _ => None,
    };
    let options = ReplayOptions {
        space_id: text(inputs, "spaceId")?.to_string(),
        remembered: remembered_of(inputs),
    };
    let notice = inputs.get("notice").unwrap_or(&JsonValue::Null);
    Ok(match check_deletion_notice(notice, entries, &options) {
        DeletionCheck::Accepted(_) => object(vec![("ok", JsonValue::Bool(true))]),
        DeletionCheck::Refused { problem, replay } => {
            let mut members = vec![
                ("ok", JsonValue::Bool(false)),
                ("problem", JsonValue::Str(problem.as_str().to_string())),
            ];
            if let Some(replay) = replay {
                members.push(("replay", JsonValue::Str(replay.as_str().to_string())));
            }
            object(members)
        }
    })
}

/// The deletion body check. Its outcome is `{ok: true}`, or `{ok: false, code, field}`.
fn deletion_wire_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(match validate_deletion(input(inputs, "body")?) {
        Ok(_) => object(vec![("ok", JsonValue::Bool(true))]),
        Err(failure) => object(vec![
            ("ok", JsonValue::Bool(false)),
            ("code", JsonValue::Str(failure.code.as_str().to_string())),
            ("field", JsonValue::Str(failure.field.to_string())),
        ]),
    })
}

// ---------------------------------------------------------------------------------------------
// The reference expansion (`expand.ts`). A case's inputs may name a log, `{"log": name}`, one of
// its entries, `{"log": name, "at": i, "patch": {…}}`, or a run, `{"repeat": x, "count": n}`. The
// outputs were computed on the expanded inputs, so every case expands before it runs.
// ---------------------------------------------------------------------------------------------

/// The named logs of `log-fixtures.json`, which the expansion resolves.
fn log_defs() -> JsonValue {
    load("log-fixtures.json")
        .get("logs")
        .cloned()
        .unwrap_or_else(|| panic!("log-fixtures.json has no `logs`"))
}

/// The entries of a named log (`resolveLog`): the first `take` entries of `from`, then its own, where
/// an entry that is a reference is one entry of another log, with its `patch` merged in.
fn resolve_log(defs: &JsonValue, name: &str) -> Vec<JsonValue> {
    let def = defs
        .get(name)
        .unwrap_or_else(|| panic!("no log named {name}"));
    let mut entries = match def.get("from") {
        Some(JsonValue::Str(from)) => {
            let inherited = resolve_log(defs, from);
            match def.get("take").and_then(safe_natural) {
                Some(take) => inherited
                    .into_iter()
                    .take(usize::try_from(take).unwrap_or(0))
                    .collect(),
                None => inherited,
            }
        }
        _ => Vec::new(),
    };
    if let Some(JsonValue::Array(items)) = def.get("entries") {
        for item in items {
            entries.push(match ref_log(item) {
                Some(log) => entry_at(defs, log, item.get("at"), item.get("patch")),
                None => item.clone(),
            });
        }
    }
    entries
}

/// One entry of a named log, as a reference names it (`entryAt`): the entry at `at` (0 when absent),
/// with `patch` deep-merged into it when there is one.
fn entry_at(
    defs: &JsonValue,
    log: &str,
    at: Option<&JsonValue>,
    patch: Option<&JsonValue>,
) -> JsonValue {
    let index = match at {
        None | Some(JsonValue::Null) => 0,
        Some(at) => safe_natural(at)
            .and_then(|at| usize::try_from(at).ok())
            .unwrap_or(usize::MAX),
    };
    let entry = resolve_log(defs, log)
        .get(index)
        .cloned()
        .unwrap_or(JsonValue::Null);
    match patch {
        None => entry,
        Some(patch) => deep_merge(&entry, patch),
    }
}

/// `base` with each key of `patch` set, recursing into objects. Any other value replaces the base's.
fn deep_merge(base: &JsonValue, patch: &JsonValue) -> JsonValue {
    let (JsonValue::Object(base_members), JsonValue::Object(patch_members)) = (base, patch) else {
        return patch.clone();
    };
    let mut merged = base_members.clone();
    for (key, value) in patch_members {
        let base_value = base.get(key).unwrap_or(&JsonValue::Null);
        let next = deep_merge(base_value, value);
        match merged.iter_mut().find(|(name, _)| name == key) {
            Some((_, slot)) => *slot = next,
            None => merged.push((key.clone(), next)),
        }
    }
    JsonValue::Object(merged)
}

/// The log a `{"log": name}` reference names.
fn ref_log(value: &JsonValue) -> Option<&str> {
    match value.get("log") {
        Some(JsonValue::Str(name)) => Some(name.as_str()),
        _ => None,
    }
}

/// The value and count of a `{"repeat": x, "count": n}` object, with `n` a natural number.
fn repeat_of(value: &JsonValue) -> Option<(&JsonValue, usize)> {
    let JsonValue::Object(members) = value else {
        return None;
    };
    let mut keys: Vec<&str> = members.iter().map(|(key, _)| key.as_str()).collect();
    keys.sort_unstable();
    if keys != ["count", "repeat"] {
        return None;
    }
    let count = usize::try_from(value.get("count").and_then(safe_natural)?).ok()?;
    Some((value.get("repeat")?, count))
}

/// Whether a value is text, which `typeof` reads as a string, lone surrogates included.
fn is_text(value: &JsonValue) -> bool {
    matches!(value, JsonValue::Str(_) | JsonValue::IllFormed(_))
}

/// A `{repeat, count}` as a value: text repeated `count` times, or a list of `count` expanded copies.
fn repeat_value(repeated: &JsonValue, count: usize, defs: &JsonValue) -> JsonValue {
    match repeated {
        JsonValue::Str(text) => JsonValue::Str(text.repeat(count)),
        JsonValue::IllFormed(units) => JsonValue::IllFormed(units.repeat(count)),
        other => JsonValue::Array((0..count).map(|_| expand_inputs(other, defs)).collect()),
    }
}

/// One item of a list. A repeat of a value that is not text is spliced in `count` times; anything else
/// is one item.
fn expand_item(item: &JsonValue, defs: &JsonValue) -> Vec<JsonValue> {
    match repeat_of(item) {
        Some((repeated, count)) if !is_text(repeated) => {
            (0..count).map(|_| expand_inputs(repeated, defs)).collect()
        }
        _ => vec![expand_inputs(item, defs)],
    }
}

/// Expands a case's inputs (`expandInputs`). The engine's scenario runner uses it too.
pub(crate) fn expand_inputs(value: &JsonValue, defs: &JsonValue) -> JsonValue {
    if let JsonValue::Array(items) = value {
        return JsonValue::Array(
            items
                .iter()
                .flat_map(|item| expand_item(item, defs))
                .collect(),
        );
    }
    if let Some((repeated, count)) = repeat_of(value) {
        return repeat_value(repeated, count, defs);
    }
    if let Some(log) = ref_log(value) {
        return match value.get("at") {
            None => JsonValue::Array(resolve_log(defs, log)),
            at => entry_at(defs, log, at, value.get("patch")),
        };
    }
    match value {
        JsonValue::Object(members) => JsonValue::Object(
            members
                .iter()
                .map(|(key, item)| (key.clone(), expand_inputs(item, defs)))
                .collect(),
        ),
        other => other.clone(),
    }
}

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

/// Runs every case of one file whose op is handled, and checks each against its committed outputs. A
/// case whose op is pending is skipped. The inputs are expanded first, because the outputs were
/// computed on the expanded inputs. It returns how many cases ran.
fn check_file(name: &str) -> usize {
    let file = load(name);
    assert!(
        file.get("cases").is_some(),
        "{name} has no `cases` array to check"
    );
    let defs = log_defs();
    let cases = cases_of(&file);
    let mut ran = 0;
    for case in &cases {
        let op = case_text(case, "op");
        if PENDING_OPS.contains(&op) {
            continue;
        }
        let case_name = case_text(case, "name");
        let inputs = expand_inputs(
            input(case, "inputs").unwrap_or_else(|_| panic!("a vector case has inputs")),
            &defs,
        );
        let expected = input(case, "outputs").unwrap_or_else(|_| panic!("a vector case has outputs"));
        let actual = run_case(op, &inputs);
        assert!(
            same_json(&actual, expected),
            "{name}: case `{case_name}` (op `{op}`) differs from its committed outputs\n  expected {}\n  actual   {}",
            show(expected),
            show(&actual)
        );
        ran += 1;
    }
    eprintln!(
        "{name}: {ran} cases ran and matched, {} pending",
        cases.len() - ran
    );
    ran
}

/// One vector file's test. A fixture file has no cases and is only read. Every other file holds cases,
/// and each one whose op is handled must run. A file whose every case is pending has nothing to run.
fn run_file(name: &str) {
    if FIXTURE_FILES.contains(&name) {
        assert!(
            load(name).get("cases").is_none(),
            "{name} is a fixture, and it holds no cases"
        );
        eprintln!("{name}: a fixture, with no cases");
        return;
    }
    let ran = check_file(name);
    assert!(
        ran > 0 || only_pending(name),
        "{name} holds cases, and none of them ran"
    );
}

/// True when every case in a file names a pending op.
fn only_pending(name: &str) -> bool {
    let file = load(name);
    cases_of(&file)
        .iter()
        .all(|case| PENDING_OPS.contains(&case_text(case, "op")))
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

// One test per top-level vector file: each one's cases must run and match their committed outputs.
#[test]
fn bundle_vectors() {
    run_file("bundle.json");
}

#[test]
fn cause_vectors() {
    run_file("cause.json");
}

#[test]
fn change_vectors() {
    run_file("change.json");
}

#[test]
fn currencies_vectors() {
    run_file("currencies.json");
}

#[test]
fn deletion_vectors() {
    run_file("deletion.json");
}

#[test]
fn envelope_vectors() {
    run_file("envelope.json");
}

#[test]
fn hold_vectors() {
    run_file("hold.json");
}

#[test]
fn jcs_vectors() {
    run_file("jcs.json");
}

#[test]
fn json_vectors() {
    run_file("json.json");
}

#[test]
fn labels_vectors() {
    run_file("labels.json");
}

#[test]
fn ledger_vectors() {
    run_file("ledger.json");
}

#[test]
fn log_fixture_vectors() {
    run_file("log-fixtures.json");
}

#[test]
fn log_vectors() {
    run_file("log.json");
}

#[test]
fn merge_vectors() {
    run_file("merge.json");
}

#[test]
fn negative_vectors() {
    run_file("negative.json");
}

#[test]
fn password_vectors() {
    run_file("password.json");
}

#[test]
fn record_vectors() {
    run_file("record.json");
}

#[test]
fn recovery_key_vectors() {
    run_file("recovery-key.json");
}

#[test]
fn recovery_wrap_vectors() {
    run_file("recovery-wrap.json");
}

#[test]
fn signature_vectors() {
    run_file("signatures.json");
}

#[test]
fn validity_vectors() {
    run_file("validity.json");
}

#[test]
fn wire_vectors() {
    run_file("wire.json");
}

// The sync-core invite, author and sharing record files (ADR 0010). Their ops are pending in this
// crate, so their cases are read and skipped; see [`PENDING_OPS`].
#[test]
fn invite_vectors() {
    run_file("invite.json");
}

#[test]
fn author_vectors() {
    run_file("author.json");
}

#[test]
fn share_records_vectors() {
    run_file("share-records.json");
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
fn guard_every_op_in_the_vectors_is_handled() {
    assert_eq!(
        HANDLED_OPS.len(),
        47,
        "the crate handles all 47 ops the vectors name"
    );
    let files = top_level_files();
    assert!(!files.is_empty(), "no top-level vector file was read");
    let unlisted = unlisted_ops(&files);
    assert!(
        unlisted.is_empty(),
        "these name an op this crate does not handle: {unlisted:#?}"
    );
    let seen = ops_seen(&files);
    for op in HANDLED_OPS {
        assert!(
            seen.iter().any(|seen_op| seen_op == *op),
            "`{op}` appears in no top-level vector: a stale entry"
        );
    }
}

/// Each pending op is named by a case, is listed once, and is not also handled. An op the mirror takes
/// on moves from [`PENDING_OPS`] to [`HANDLED_OPS`], so a name in both lists is a mistake.
#[test]
fn pending_ops_are_named_and_not_handled() {
    let files = top_level_files();
    let seen = ops_seen(&files);
    assert_eq!(
        PENDING_OPS.len(),
        11,
        "the sync-core vectors name 11 ops this crate does not run yet"
    );
    for op in PENDING_OPS {
        assert_eq!(
            PENDING_OPS.iter().filter(|listed| *listed == op).count(),
            1,
            "`{op}` is listed more than once in PENDING_OPS"
        );
        assert!(!HANDLED_OPS.contains(op), "`{op}` is both pending and handled");
        assert!(
            seen.iter().any(|seen_op| seen_op == *op),
            "`{op}` is pending, but no vector names it: a stale entry"
        );
    }
}

#[test]
fn a_log_entry_number_is_read_as_a_javascript_number() {
    let fixtures = load("log-fixtures.json");
    let defs = fixtures.get("logs").expect("log-fixtures.json has logs");
    let genesis = resolve_log(defs, "valid").remove(0);
    let with = |name: &str, value: JsonValue| -> JsonValue {
        match &genesis {
            JsonValue::Object(members) => JsonValue::Object(
                members
                    .iter()
                    .map(|(key, item)| {
                        let kept = if key == name {
                            value.clone()
                        } else {
                            item.clone()
                        };
                        (key.clone(), kept)
                    })
                    .collect(),
            ),
            other => other.clone(),
        }
    };
    assert!(
        entry_shape(&genesis).is_some(),
        "the valid log's genesis entry has the entry shape"
    );
    // The reader gives JSON `-0` and `1.0` the integers 0 and 1, which are the genesis's own values.
    assert!(entry_shape(&with("n", JsonValue::Int(0))).is_some());
    assert!(entry_shape(&with("epoch", JsonValue::Int(1))).is_some());
    // Above 2^53 - 1 an `n` is not a safe integer, and an `epoch` above a u32 is not an epoch.
    assert!(entry_shape(&with("n", JsonValue::Int(9_007_199_254_740_992))).is_none());
    assert!(entry_shape(&with("epoch", JsonValue::Int(4_294_967_296))).is_none());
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
    // Above 2^53 a JSON number rounds to the nearest double, as JavaScript's does.
    assert_eq!(
        show(&parse("9007199254740993").unwrap()),
        "9007199254740992"
    );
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
fn expansion_resolves_logs_entries_patches_and_runs_as_the_reference_does() {
    let defs = parse(r#"{"a":{"entries":[{"k":1,"v":0},{"k":2,"v":0}]},"b":{"from":"a","take":1,"entries":[{"log":"a","at":1,"patch":{"v":7}},null]}}"#).unwrap();
    let inputs = parse(r#"{"entries":{"log":"b"},"text":{"repeat":"ab","count":2},"runs":[{"repeat":{"z":1},"count":2},{"repeat":"ab","count":2},"x"],"one":{"log":"a","at":0,"patch":{"k":5}}}"#).unwrap();
    let expected = parse(r#"{"entries":[{"k":1,"v":0},{"k":2,"v":7},null],"text":"abab","runs":[{"z":1},{"z":1},"abab","x"],"one":{"k":5,"v":0}}"#).unwrap();
    let expanded = expand_inputs(&inputs, &defs);
    assert!(
        same_json(&expanded, &expected),
        "expanded to {}",
        show(&expanded)
    );
}
