//! The vector harness (OpenJot ADR 0024, decision 2). It reads the committed vector files of
//! `packages/sync-core/vectors/` in place, runs each case's op through this crate's core, and checks
//! that the derived outputs equal the committed ones.
//!
//! [`run_case`] mirrors `runCase(op, inputs)` in `packages/sync-core/scripts/vectors/ops.ts`: an op
//! that fails with a `SyncError` returns `{error: code}`, as the TypeScript op does. The guard test
//! fails on any op in a top-level vector file that neither [`HANDLED_OPS`] nor [`PENDING_OPS`] lists;
//! a pending op's cases are read and skipped until its mirror lands.
//!
//! Two things differ from a plain `serde_json` read. A vector may hold a lone surrogate (`jcs.json`
//! and `wire.json` do), which `serde_json` refuses, so this module has its own reader, and a value
//! is held as [`JsonValue`]. And the signature op records noble's ZIP-215 verdict beside the strict
//! one, which [`zip215_accepts`] reproduces with curve25519-dalek.
//!
//! The file is also built for the `sync-oracle` bin (`sync-harness`), which uses [`run_case`] and [`parse`]
//! only. The replay tests use the other helpers, so in that build they are dead code by design.

#![cfg_attr(not(test), allow(dead_code))]

use std::collections::BTreeMap;
use std::path::Path;

use curve25519_dalek::constants::ED25519_BASEPOINT_POINT;
use curve25519_dalek::edwards::{CompressedEdwardsY, EdwardsPoint};
use curve25519_dalek::scalar::Scalar;
use curve25519_dalek::traits::IsIdentity;
use sha2::{Digest, Sha512};
use zeroize::Zeroizing;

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
use super::invite::{JoinCheck, check_join_request, make_join_request};
use super::invite_binding::invite_id_of;
use super::invite_link::{format_invite_link, parse_invite_link};
use super::kit_auth::{
    derive_kit_auth_key, kit_challenge_message, sign_kit_challenge, verify_kit_challenge,
};
use super::kit_link::{format_kit_link, parse_kit_link};
use super::key_change_request::{
    NewPublicKeys, key_change_request_message, sign_key_change_request, verify_key_change_request,
};
use super::jcs::{JsonObject, JsonValue, canonicalize, js_number, number, object, safe_natural};
use super::json_read::read_json;
use super::labels::label;
use super::ledger::AccountIndex;
use super::ledger_account::validate_account;
use super::ledger_problem::{Problem, Validation};
use super::ledger_validate::validate_transaction;
use super::log_author::{Author, AuthorInput, Authored, Written, author_entry, entry_json};
use super::log_entry::entry_hash;
use super::log_replay::{Remembered, ReplayFailure, ReplayOptions, replay_log};
use super::log_rules::Kind;
use super::log_seal::EpochKeys;
use super::log_shape::entry_shape;
use super::log_state::{LogState, PublicKeys};
use super::merge::{merge_records, record_json, set_field};
use super::password::{Argon2Params, argon2_error, derive_argon2_key};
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
use super::share_fields::ShareProblem;
use super::share_records::validate_share_record;
use super::state_hash::state_hash;
use super::suite::open;
use super::validity::{ChangeClaim, check_change};
use super::wire_deletion::validate_deletion;
use super::wire_fields::{WireFailure, WireResult};
use super::wire_invite::{
    InviteListing, validate_invite_create, validate_invites_response, validate_join_status,
};
use super::wire_join::{JoinRequest, PendingRequest, validate_join_request};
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
    "bundle-signed-previous",
    "kit-auth-derive",
    "kit-challenge-message",
    "kit-challenge-sign",
    "kit-challenge-verify",
    "kit-link-format",
    "kit-link-parse",
    "key-change-request-message",
    "key-change-request-sign",
    "key-change-request-verify",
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

/// The ops the sync-core vectors name that this crate does not run yet. Their cases are read and
/// skipped until the Rust mirror of an op lands; the mirror then moves that op to [`HANDLED_OPS`].
/// The differential oracle answers `{unmirrored}` for these ops (see `oracle::answer`), so they are
/// not compared. Every op is mirrored today.
pub const PENDING_OPS: &[&str] = &[];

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
        "bundle-signed-previous" => bundle_signed_previous_op(inputs),
        "kit-auth-derive" => kit_auth_derive_op(inputs),
        "kit-challenge-message" => kit_challenge_message_op(inputs),
        "kit-challenge-sign" => kit_challenge_sign_op(inputs),
        "kit-challenge-verify" => kit_challenge_verify_op(inputs),
        "kit-link-format" => kit_link_format_op(inputs),
        "kit-link-parse" => kit_link_parse_op(inputs),
        "key-change-request-message" => key_change_request_message_op(inputs),
        "key-change-request-sign" => key_change_request_sign_op(inputs),
        "key-change-request-verify" => key_change_request_verify_op(inputs),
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
        "invite-id" => invite_id_op(inputs),
        "join-request-make" => join_request_make_op(inputs),
        "join-request-check" => join_request_check_op(inputs),
        "invite-link-format" => invite_link_format_op(inputs),
        "invite-link-parse" => invite_link_parse_op(inputs),
        "wire-invite-create" => wire_invite_create_op(inputs),
        "wire-join-request" => wire_join_request_op(inputs),
        "wire-invites-response" => wire_invites_response_op(inputs),
        "wire-join-status" => wire_join_status_op(inputs),
        "log-author" => log_author_op(inputs),
        "share-record" => share_record_op(inputs),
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

/// The Argon2id parameters of a case's `m`, `t` and `p` inputs. A number that is not an integer is
/// `argon2-params`, as the TypeScript core's range check answers it; a non-number is `invalid-input`.
fn params(inputs: &JsonValue) -> Result<Argon2Params, SyncError> {
    let member = |name: &str| match input(inputs, name)? {
        JsonValue::Int(value) => Ok(*value),
        JsonValue::Float(_) => Err(argon2_error("Argon2id m, t and p must be integers")),
        _ => Err(malformed(name, "an integer")),
    };
    Ok(Argon2Params {
        m: member("m")?,
        t: member("t")?,
        p: member("p")?,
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

/// `json-read`: the value a text reads as under the one JSON reading rule (ADR 0011, decision 1), or its refusal.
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
        previous_encrypted_identity: None,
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
// The invite, join request, invite link, author and sharing record ops (ADR 0010, decisions 1 to 6).
// ---------------------------------------------------------------------------------------------

/// The public keys of a case's `publicKeys` input.
fn public_keys_of(inputs: &JsonValue) -> Result<PublicKeys, SyncError> {
    let keys = input(inputs, "publicKeys")?;
    Ok(PublicKeys {
        x25519: text(keys, "x25519")?.to_string(),
        ed25519: text(keys, "ed25519")?.to_string(),
    })
}

/// Public keys as the vectors record them: lowercase hex under each name.
fn public_keys_json(keys: &PublicKeys) -> JsonValue {
    object(vec![
        ("x25519", JsonValue::Str(keys.x25519.clone())),
        ("ed25519", JsonValue::Str(keys.ed25519.clone())),
    ])
}

/// A join request as the wire carries it: its account, public keys, MAC and sealed card.
fn join_request_json(request: &JoinRequest) -> JsonValue {
    object(vec![
        ("account_id", JsonValue::Str(request.account_id.clone())),
        ("public_keys", public_keys_json(&request.public_keys)),
        ("mac", JsonValue::Str(request.mac.clone())),
        ("card", JsonValue::Str(request.card.clone())),
    ])
}

/// A request a listing shows: the request's fields, with the time the relay received it beside them.
fn pending_request_json(pending: &PendingRequest) -> JsonValue {
    let mut members = match join_request_json(&pending.request) {
        JsonValue::Object(members) => members,
        _ => Vec::new(),
    };
    members.push((
        "received_at".to_string(),
        JsonValue::Int(pending.received_at),
    ));
    JsonValue::Object(members)
}

/// One open invite of a space, as the invites response lists it.
fn listing_json(listing: &InviteListing) -> JsonValue {
    object(vec![
        ("invite_id", JsonValue::Str(listing.invite_id.clone())),
        ("role", JsonValue::Str(listing.role.as_str().to_string())),
        ("expires_at", JsonValue::Int(listing.expires_at)),
        ("created_by", JsonValue::Str(listing.created_by.clone())),
        (
            "request",
            listing
                .request
                .as_ref()
                .map_or(JsonValue::Null, pending_request_json),
        ),
    ])
}

/// A wire check's answer as the invite vectors record it: `{ok: true, value}` with the decoded value,
/// or `{ok: false, code, field}` for the first field refused.
fn wire_value_outcome<T>(result: WireResult<T>, value: impl FnOnce(T) -> JsonValue) -> JsonValue {
    match result {
        Ok(decoded) => object(vec![
            ("ok", JsonValue::Bool(true)),
            ("value", value(decoded)),
        ]),
        Err(failure) => object(vec![
            ("ok", JsonValue::Bool(false)),
            ("code", JsonValue::Str(failure.code.as_str().to_string())),
            ("field", JsonValue::Str(failure.field.to_string())),
        ]),
    }
}

/// `invite-id`: the id of a secret's invite, the first sixteen bytes of its labelled hash.
fn invite_id_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let invite_id = invite_id_of(&hex(inputs, "secret")?)?;
    one("inviteId", hex_out(&invite_id))
}

/// `join-request-make`: the join request an invitee sends. Its random stream must be used up exactly.
fn join_request_make_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let mut random = stream(inputs)?;
    let request = make_join_request(
        &hex(inputs, "secret")?,
        text(inputs, "spaceId")?,
        text(inputs, "accountId")?,
        &public_keys_of(inputs)?,
        text(inputs, "name")?,
        &mut random,
    )?;
    assert_used(&random);
    one("request", join_request_json(&request))
}

/// `join-request-check`: the inviter's check of a join request, with the name it verifies.
fn join_request_check_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let check = check_join_request(
        &hex(inputs, "secret")?,
        text(inputs, "spaceId")?,
        inputs.get("request"),
    )?;
    Ok(match check {
        JoinCheck::Refused(problem) => object(vec![
            ("ok", JsonValue::Bool(false)),
            ("problem", JsonValue::Str(problem.as_str().to_string())),
        ]),
        JoinCheck::Verified {
            account_id,
            public_keys,
            name,
            safety_code,
        } => object(vec![
            ("ok", JsonValue::Bool(true)),
            ("accountId", JsonValue::Str(account_id)),
            ("publicKeys", public_keys_json(&public_keys)),
            ("name", JsonValue::Str(name)),
            ("safetyCode", JsonValue::Str(safety_code)),
        ]),
    })
}

// The sync-core rotation bundle, kit auth, kit link and key-change request ops (ADR 0012).

/// The challenge fields a kit challenge signs, read from a case's inputs.
struct Challenge<'a> {
    owner: &'a str,
    kit_id: &'a str,
    holder: &'a str,
    challenge_id: &'a str,
    nonce: Vec<u8>,
}

fn challenge_of(inputs: &JsonValue) -> Result<Challenge<'_>, SyncError> {
    Ok(Challenge {
        owner: text(inputs, "owner")?,
        kit_id: text(inputs, "kitId")?,
        holder: text(inputs, "holder")?,
        challenge_id: text(inputs, "challengeId")?,
        nonce: hex(inputs, "nonce")?,
    })
}

/// The new public keys of a key-change request, read from hex inputs.
fn new_keys_of(inputs: &JsonValue) -> Result<NewPublicKeys, SyncError> {
    Ok(NewPublicKeys {
        x25519: hex(inputs, "x25519")?,
        ed25519: hex(inputs, "ed25519")?,
    })
}

/// `bundle-signed-previous`: a signed bundle, with `previousEncryptedIdentity` when the case names one.
fn bundle_signed_previous_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let seed = hex(inputs, "ed25519Seed")?;
    let public = ed25519_public_key(&seed)?;
    let account_id = text(inputs, "accountId")?;
    let bundle = KeyBundle {
        version: int(inputs, "version")?,
        account_id: account_id.to_string(),
        x25519_public: text(inputs, "x25519")?.to_string(),
        ed25519_public: to_hex(&public),
        encrypted_identity: text(inputs, "encryptedIdentity")?.to_string(),
        wraps: Vec::new(),
        previous_encrypted_identity: match inputs.get("previousEncryptedIdentity") {
            Some(JsonValue::Str(previous)) => Some(previous.clone()),
            _ => None,
        },
    };
    let signed = sign_key_bundle(&bundle, &seed)?;
    let verifies = verify_key_bundle(
        &signed,
        &BundleExpectation {
            trusted_signing_key: &public,
            account_id,
            last_seen_version: 1,
        },
    )?;
    Ok(object(vec![
        ("signed", signed),
        (
            "signedMessageHex",
            hex_out(&bundle_message(&bundle)?),
        ),
        ("verifies", JsonValue::Bool(verifies)),
    ]))
}

/// `kit-auth-derive`: the kit sign-in seed and its public key.
fn kit_auth_derive_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let key = derive_kit_auth_key(&hex(inputs, "kitKey")?)?;
    Ok(object(vec![
        ("seed", hex_out(&key.seed)),
        ("publicKey", hex_out(&key.public_key)),
    ]))
}

/// `kit-challenge-message`: the bytes a kit challenge signs.
fn kit_challenge_message_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let c = challenge_of(inputs)?;
    let message = kit_challenge_message(c.owner, c.kit_id, c.holder, c.challenge_id, &c.nonce)?;
    one("message", hex_out(&message))
}

/// `kit-challenge-sign`: the signature of a kit challenge, made from the kit key.
fn kit_challenge_sign_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let c = challenge_of(inputs)?;
    let signature = sign_kit_challenge(
        &hex(inputs, "kitKey")?,
        c.owner,
        c.kit_id,
        c.holder,
        c.challenge_id,
        &c.nonce,
    )?;
    one("signature", hex_out(&signature))
}

/// `kit-challenge-verify`: whether a kit challenge signature verifies under the kit's sign-in key.
fn kit_challenge_verify_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let c = challenge_of(inputs)?;
    let verifies = verify_kit_challenge(
        &hex(inputs, "publicKey")?,
        c.owner,
        c.kit_id,
        c.holder,
        c.challenge_id,
        &c.nonce,
        &hex(inputs, "signature")?,
    );
    one("verifies", JsonValue::Bool(verifies))
}

/// `kit-link-format`: the kit link a printed sheet carries.
fn kit_link_format_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let relay = match inputs.get("relay") {
        Some(JsonValue::Str(relay)) => Some(relay.as_str()),
        _ => None,
    };
    let link = format_kit_link(
        text(inputs, "owner")?,
        text(inputs, "kitId")?,
        &hex(inputs, "kitKey")?,
        relay,
    )?;
    one("link", JsonValue::Str(link))
}

/// `kit-link-parse`: the fields a kit link names, with the relay only when the link names one.
fn kit_link_parse_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let link = parse_kit_link(text(inputs, "link")?)?;
    let mut members: Vec<(&str, JsonValue)> = vec![
        ("owner", JsonValue::Str(link.owner)),
        ("kitId", JsonValue::Str(link.kit_id)),
        ("kitKey", hex_out(&link.kit_key)),
    ];
    if let Some(relay) = link.relay {
        members.push(("relay", JsonValue::Str(relay)));
    }
    Ok(object(members))
}

/// `key-change-request-message`: the bytes a non-owned space key-change request signs.
fn key_change_request_message_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let message = key_change_request_message(
        text(inputs, "spaceId")?,
        text(inputs, "accountId")?,
        &new_keys_of(inputs)?,
    )?;
    one("message", hex_out(&message))
}

/// `key-change-request-sign`: the request, signed by the member's new Ed25519 seed.
fn key_change_request_sign_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let signature = sign_key_change_request(
        &hex(inputs, "ed25519Seed")?,
        text(inputs, "spaceId")?,
        text(inputs, "accountId")?,
        &new_keys_of(inputs)?,
    )?;
    one("signature", hex_out(&signature))
}

/// `key-change-request-verify`: whether a request signature verifies under its own Ed25519 key.
fn key_change_request_verify_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let verifies = verify_key_change_request(
        text(inputs, "spaceId")?,
        text(inputs, "accountId")?,
        &new_keys_of(inputs)?,
        &hex(inputs, "signature")?,
    );
    one("verifies", JsonValue::Bool(verifies))
}

/// `invite-link-format`: the link an inviter writes. The relay is written only when the case names one.
fn invite_link_format_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let relay = match inputs.get("relay") {
        Some(JsonValue::Str(relay)) => Some(relay.as_str()),
        _ => None,
    };
    let link = format_invite_link(
        text(inputs, "spaceId")?,
        &hex(inputs, "genesis")?,
        text(inputs, "inviter")?,
        &hex(inputs, "secret")?,
        relay,
    )?;
    one("link", JsonValue::Str(link))
}

/// `invite-link-parse`: the fields a link names, with the relay only when the link names one.
fn invite_link_parse_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let link = parse_invite_link(text(inputs, "text")?)?;
    let mut members: Vec<(&str, JsonValue)> = vec![
        ("spaceId", JsonValue::Str(link.space_id)),
        ("genesis", hex_out(&link.genesis_hash)),
        ("inviter", JsonValue::Str(link.inviter)),
        ("secret", hex_out(&link.secret)),
    ];
    if let Some(relay) = link.relay {
        members.push(("relay", JsonValue::Str(relay)));
    }
    Ok(object(members))
}

/// `wire-invite-create`: the body that registers an invite.
fn wire_invite_create_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_value_outcome(
        validate_invite_create(Some(inputs)),
        |create| {
            object(vec![
                ("invite_id", JsonValue::Str(create.invite_id)),
                ("role", JsonValue::Str(create.role.as_str().to_string())),
                ("expires_at", JsonValue::Int(create.expires_at)),
            ])
        },
    ))
}

/// `wire-join-request`: a join request as the relay sends it.
fn wire_join_request_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_value_outcome(
        validate_join_request(Some(inputs)),
        |request| join_request_json(&request),
    ))
}

/// `wire-invites-response`: the open invites of a space, each with the request waiting on it.
fn wire_invites_response_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_value_outcome(
        validate_invites_response(Some(inputs)),
        |listings| {
            object(vec![(
                "invites",
                JsonValue::Array(listings.iter().map(listing_json).collect()),
            )])
        },
    ))
}

/// `wire-join-status`: the status of a join request, which is only `pending`.
fn wire_join_status_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(wire_value_outcome(
        validate_join_status(Some(inputs)),
        |()| object(vec![("status", JsonValue::Str("pending".to_string()))]),
    ))
}

/// The epoch keys a case gives its author, by epoch number (its `epochKeys` rows).
fn epoch_keys_of(inputs: &JsonValue) -> Result<BTreeMap<i64, EpochKeys>, SyncError> {
    let rows = match input(inputs, "epochKeys")? {
        JsonValue::Array(rows) => rows,
        _ => return Err(malformed("epochKeys", "a list")),
    };
    rows.iter()
        .map(|row| -> Result<(i64, EpochKeys), SyncError> {
            Ok((
                int(row, "epoch")?,
                EpochKeys {
                    space_key: Zeroizing::new(hex(row, "spaceKey")?),
                    index_key: Zeroizing::new(hex(row, "indexKey")?),
                },
            ))
        })
        .collect()
}

/// A written entry as the log-author vectors record it: the entry, its envelopes and, when it starts an
/// epoch, the new epoch's keys.
fn written_json(written: &Written) -> JsonValue {
    let envelopes: Vec<JsonValue> = written
        .envelopes
        .iter()
        .map(|envelope| {
            object(vec![
                ("recipient", JsonValue::Str(envelope.recipient.clone())),
                ("epoch", JsonValue::Int(envelope.epoch)),
                ("sealed", hex_out(&envelope.sealed)),
            ])
        })
        .collect();
    let mut members: Vec<(&str, JsonValue)> = vec![
        ("ok", JsonValue::Bool(true)),
        ("entry", entry_json(&written.entry)),
        ("envelopes", JsonValue::Array(envelopes)),
    ];
    if let Some((epoch, keys)) = &written.new_epoch {
        members.push((
            "newEpoch",
            object(vec![
                ("epoch", JsonValue::Int(*epoch)),
                ("spaceKey", hex_out(&keys.space_key)),
                ("indexKey", hex_out(&keys.index_key)),
            ]),
        ));
    }
    object(members)
}

/// `log-author`: the log replays, then its author writes the next membership entry on it. A refusal gives
/// its problem; a written entry gives its JSON, its envelopes and the new epoch's keys.
fn log_author_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    let entries = entries_of(inputs)?;
    let state = match replay_log(
        entries,
        &ReplayOptions {
            space_id: first_space(entries),
            remembered: None,
        },
    ) {
        Ok(state) => state,
        Err(failure) => panic!(
            "the log of a log-author case does not replay: {}",
            failure.problem.as_str()
        ),
    };
    let author = Author {
        account_id: text(inputs, "author")?.to_string(),
        signing_seed: Zeroizing::new(hex(inputs, "signingSeed")?),
    };
    let kind_text = text(inputs, "kind")?;
    let kind = Kind::parse(kind_text)
        .unwrap_or_else(|| panic!("the vector's kind `{kind_text}` is not a kind"));
    let body = members(input(inputs, "body")?)?;
    let epoch_keys = epoch_keys_of(inputs)?;
    let mut random = stream(inputs)?;
    let authored = author_entry(AuthorInput {
        state: &state,
        author: &author,
        kind,
        body: &body,
        epoch_keys: &epoch_keys,
        random: &mut random,
    })?;
    assert_used(&random);
    Ok(match authored {
        Authored::Written(written) => written_json(&written),
        Authored::Refused(problem) => object(vec![
            ("ok", JsonValue::Bool(false)),
            ("problem", JsonValue::Str(problem.as_str().to_string())),
        ]),
    })
}

/// `share-record`: a sharing record's values, checked for its type and id.
fn share_record_op(inputs: &JsonValue) -> Result<JsonValue, SyncError> {
    Ok(
        match validate_share_record(
            text(inputs, "type")?,
            text(inputs, "id")?,
            input(inputs, "values")?,
        ) {
            Ok(()) => object(vec![("ok", JsonValue::Bool(true))]),
            Err(problems) => object(vec![
                ("ok", JsonValue::Bool(false)),
                (
                    "problems",
                    JsonValue::Array(problems.iter().map(share_problem_json).collect()),
                ),
            ]),
        },
    )
}

/// One sharing-record problem: its code, and the field it names when it names one.
fn share_problem_json(problem: &ShareProblem) -> JsonValue {
    let mut members: Vec<(&str, JsonValue)> =
        vec![("code", JsonValue::Str(problem.code.as_str().to_string()))];
    if let Some(field) = &problem.field {
        members.push(("field", JsonValue::Str(field.clone())));
    }
    object(members)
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

/// Runs every case of one file and checks each against its committed outputs, with [`PENDING_OPS`]
/// as the pending list. It returns how many cases ran.
fn check_file(name: &str) -> usize {
    check_file_with_pending(name, PENDING_OPS).0
}

/// [`check_file`] with the pending list named, so a test can reach the pending path while
/// [`PENDING_OPS`] is empty. A pending op's cases are read and skipped, not run, and counted: the
/// pair returned is `(ran, skipped as pending)`. The inputs are expanded first, because the outputs
/// were computed on the expanded inputs.
fn check_file_with_pending(name: &str, pending: &[&str]) -> (usize, usize) {
    let file = load(name);
    assert!(
        file.get("cases").is_some(),
        "{name} has no `cases` array to check"
    );
    let defs = log_defs();
    let cases = cases_of(&file);
    let mut ran = 0;
    let mut skipped = 0;
    for case in &cases {
        let op = case_text(case, "op");
        let case_name = case_text(case, "name");
        if pending.contains(&op) {
            skipped += 1;
            continue;
        }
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
    eprintln!("{name}: {ran} cases ran and matched, {skipped} pending skipped");
    (ran, skipped)
}

/// One vector file's test. A fixture file has no cases and is only read. Every other file holds cases,
/// and each one must run and match its committed outputs.
fn run_file(name: &str) {
    if FIXTURE_FILES.contains(&name) {
        assert!(
            load(name).get("cases").is_none(),
            "{name} is a fixture, and it holds no cases"
        );
        eprintln!("{name}: a fixture, with no cases");
        return;
    }
    let (ran, skipped) = check_file_with_pending(name, PENDING_OPS);
    assert!(
        ran + skipped > 0,
        "{name} holds cases, and none of them ran or was skipped as pending"
    );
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

/// The ops a vector file names that neither [`HANDLED_OPS`] nor [`PENDING_OPS`] covers, and the
/// files that have no `cases` and are not fixtures.
fn unlisted_ops(files: &[(String, JsonValue)]) -> Vec<String> {
    unlisted_ops_with_pending(files, PENDING_OPS)
}

/// [`unlisted_ops`] with the pending list named, so a test can reach the pending path while
/// [`PENDING_OPS`] is empty. An op in the pending list is listed, so its cases are read and skipped
/// (see [`check_file_with_pending`]) until its mirror lands in [`HANDLED_OPS`].
fn unlisted_ops_with_pending(files: &[(String, JsonValue)], pending: &[&str]) -> Vec<String> {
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
            if !HANDLED_OPS.contains(&op) && !pending.contains(&op) {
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

// The sync-core invite, author and sharing record files (ADR 0010): every case runs.
#[test]
fn invite_vectors() {
    run_file("invite.json");
}

#[test]
fn author_vectors() {
    run_file("author.json");
}

#[test]
fn kit_vectors() {
    run_file("kit.json");
}

#[test]
fn rotation_vectors() {
    run_file("rotation.json");
}

/// Every entry `log-author` writes replays with the existing `replay_log`, on the log it was written on
/// (ADR 0010, decision 5): the written entry extends the log, and the replayed state counts it.
#[test]
fn author_entries_replay_with_the_existing_replay_log() {
    let file = load("author.json");
    let defs = log_defs();
    let mut replayed = 0;
    for case in cases_of(&file) {
        let inputs = expand_inputs(
            input(case, "inputs").expect("an author case has inputs"),
            &defs,
        );
        let actual = run_case("log-author", &inputs);
        if !matches!(actual.get("ok"), Some(JsonValue::Bool(true))) {
            continue;
        }
        let entry = input(&actual, "entry").expect("a written entry is present");
        let log_so_far = entries_of(&inputs).expect("a log-author case has entries");
        let mut log = log_so_far.to_vec();
        log.push(entry.clone());
        let options = ReplayOptions {
            space_id: first_space(log_so_far),
            remembered: None,
        };
        let name = case_text(case, "name");
        let state = replay_log(&log, &options).unwrap_or_else(|failure| {
            panic!(
                "{name}: the written entry does not replay: {}",
                failure.problem.as_str()
            )
        });
        let Ok(count) = int(entry, "n") else {
            panic!("{name}: the written entry has no `n`");
        };
        assert_eq!(
            state.n, count,
            "{name}: the replayed state counts the written entry"
        );
        replayed += 1;
    }
    assert!(replayed > 0, "no author case wrote an entry to replay");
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
        68,
        "the crate handles all 68 ops the vectors name"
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

#[test]
fn the_input_helpers_refuse_a_missing_or_wrongly_typed_input_as_invalid_input() {
    let empty = parse("{}").unwrap();
    assert_eq!(
        input(&empty, "absent").unwrap_err().code,
        SyncErrorCode::InvalidInput
    );
    let given = parse(r#"{"n":1,"s":"text","f":1.5}"#).unwrap();
    assert_eq!(input(&given, "n").unwrap(), &JsonValue::Int(1));
    assert_eq!(text(&given, "s").unwrap(), "text");
    assert_eq!(
        text(&given, "n").unwrap_err().code,
        SyncErrorCode::InvalidInput,
        "a number is not text"
    );
    assert_eq!(
        int(&given, "f").unwrap_err().code,
        SyncErrorCode::InvalidInput,
        "a float is not an integer"
    );
    assert_eq!(int(&given, "n").unwrap(), 1);
    let ill_formed = parse(r#"{"s":"\ud800"}"#).unwrap();
    assert!(
        matches!(ill_formed.get("s"), Some(JsonValue::IllFormed(_))),
        "the fixture holds a lone surrogate"
    );
    assert_eq!(
        text(&ill_formed, "s").unwrap_err().code,
        SyncErrorCode::InvalidInput,
        "a lone surrogate is not text a UTF-8 op can read"
    );
}

#[test]
fn text_units_reads_each_lone_surrogate_as_one_replacement_character() {
    let ill_formed = parse(r#"{"s":"a\ud800b\udc00"}"#).unwrap();
    assert_eq!(
        text_units(&ill_formed, "s").unwrap().as_ref(),
        "a\u{fffd}b\u{fffd}",
        "one U+FFFD per lone-surrogate code unit, as TypeScript reads the length"
    );
    let text = parse(r#"{"s":"plain"}"#).unwrap();
    assert_eq!(text_units(&text, "s").unwrap().as_ref(), "plain");
    assert_eq!(
        text_units(&text, "absent").unwrap_err().code,
        SyncErrorCode::InvalidInput
    );
}

#[test]
fn params_refuse_a_float_as_argon2_params_and_a_non_number_as_invalid_input() {
    let integers = parse(r#"{"m":8192,"t":3,"p":2}"#).unwrap();
    assert_eq!(
        params(&integers).unwrap(),
        Argon2Params {
            m: 8192,
            t: 3,
            p: 2
        }
    );
    let float = parse(r#"{"m":1.5,"t":1,"p":1}"#).unwrap();
    assert_eq!(
        params(&float).unwrap_err().code,
        SyncErrorCode::Argon2Params
    );
    let word = parse(r#"{"m":"8192","t":1,"p":1}"#).unwrap();
    assert_eq!(
        params(&word).unwrap_err().code,
        SyncErrorCode::InvalidInput
    );
}

#[test]
fn members_refuses_a_non_object_as_invalid_input() {
    let fields = parse(r#"{"a":1}"#).unwrap();
    assert_eq!(members(&fields).unwrap().len(), 1);
    for given in [r#"[1]"#, r#""text""#, "null"] {
        let value = parse(given).unwrap();
        assert_eq!(
            members(&value).unwrap_err().code,
            SyncErrorCode::InvalidInput,
            "{given}"
        );
    }
}

#[test]
fn every_handled_op_refuses_empty_inputs_without_panicking() {
    // The wire validators among the handled ops answer their verdict shape instead of `{error}`:
    // with no top-level field they report `missing-field` under `valid` (the wire ops) or `ok`
    // (the invite ops), which is the answer their TypeScript validators give.
    const VERDICT_OPS: &[&str] = &[
        "wire-push",
        "wire-pull",
        "wire-pull-response",
        "wire-log-append",
        "wire-invite-create",
        "wire-join-request",
        "wire-invites-response",
        "wire-join-status",
    ];
    let empty = parse("{}").unwrap();
    for op in HANDLED_OPS {
        let answer = run_case(op, &empty);
        if VERDICT_OPS.contains(op) {
            let refusal = answer.get("valid").or_else(|| answer.get("ok"));
            assert_eq!(
                refusal,
                Some(&JsonValue::Bool(false)),
                "{op} on empty inputs: {}",
                show(&answer)
            );
            assert_eq!(
                answer.get("code"),
                Some(&JsonValue::Str("missing-field".to_string())),
                "{op} on empty inputs: {}",
                show(&answer)
            );
            continue;
        }
        let JsonValue::Object(members) = &answer else {
            panic!("{op} on empty inputs answers {}", show(&answer));
        };
        assert_eq!(members.len(), 1, "{op} on empty inputs: {}", show(&answer));
        assert!(
            matches!(answer.get("error"), Some(JsonValue::Str(code)) if !code.is_empty()),
            "{op} on empty inputs is not an error answer: {}",
            show(&answer)
        );
    }
}

#[test]
fn a_pending_op_is_listed_and_an_unknown_op_is_still_reported() {
    let case = |name: &str, op: &str| {
        object(vec![
            ("name", JsonValue::Str(name.to_string())),
            ("op", JsonValue::Str(op.to_string())),
        ])
    };
    let file = JsonValue::Object(vec![(
        "cases".to_string(),
        JsonValue::Array(vec![
            case("a pending case", "pending-op"),
            case("a made-up case", "fake-op"),
        ]),
    )]);
    let files = [("fake.json".to_string(), file)];
    let unlisted = unlisted_ops_with_pending(&files, &["pending-op"]);
    assert_eq!(unlisted.len(), 1, "{unlisted:?}");
    assert!(unlisted[0].contains("fake-op"), "{unlisted:?}");
    assert!(
        !unlisted.iter().any(|entry| entry.contains("pending-op")),
        "the pending op's cases are read and skipped, not reported: {unlisted:?}"
    );
    // With the real pending list (empty today) the same file reports both.
    let unlisted = unlisted_ops(&files);
    assert_eq!(unlisted.len(), 2, "{unlisted:?}");
}

/// An op listed in both would be skipped silently, because the replay checks the pending list first.
#[test]
fn no_op_is_both_handled_and_pending() {
    for op in PENDING_OPS {
        assert!(!HANDLED_OPS.contains(op), "`{op}` is in both HANDLED_OPS and PENDING_OPS");
    }
}

#[test]
fn the_replay_skips_and_counts_a_pending_ops_cases() {
    // `labels.json` holds only `label` cases.
    let (ran, skipped) = check_file_with_pending("labels.json", &["label"]);
    assert_eq!(ran, 0, "no pending case ran");
    assert!(skipped > 0, "the pending cases were counted, not lost");
    let (ran_as_handled, skipped_as_handled) = check_file_with_pending("labels.json", PENDING_OPS);
    assert_eq!(skipped_as_handled, 0);
    assert_eq!(ran_as_handled, skipped);
}

