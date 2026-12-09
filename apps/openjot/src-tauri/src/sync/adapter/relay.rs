//! The relay (`docs/sync-adapter.md`, "The relay"). `RelayPort` has the seven calls a device makes; `HttpRelay` makes them
//! over HTTP with reqwest, and the tests make them on an in-memory relay. Every request body is checked before it is sent:
//! a key bundle by its shape, and the other bodies by core's wire validators. Every reply is read by `json.rs` and checked
//! as the CLI's reply schemas check it (`apps/cli/src/sync/relay/replies.ts`): strict objects, exact keys, hex lengths. A
//! relay's own error word is never kept: each failure is a [`Failure`] with a fixed code.

use std::future::Future;
use std::time::Duration;

use serde_json::{Value, json};
use zeroize::Zeroizing;

use crate::sync::adapter::json::read_relay_json;
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_log::validate_log_append;
use crate::sync::core::wire_pull::validate_pull;
use crate::sync::core::wire_pull_response::validate_pull_response;
use crate::sync::core::wire_push::validate_push;
use crate::sync::engine::convert::to_serde;
use crate::sync::engine::state::is_generation_hex;

/// How long one request may take before the relay is unreachable.
pub const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// The pull page size the engine asks for. The wire limit is 1000 changes. At the 64 KiB ciphertext limit a change is
/// about 87 KB in base64, so a page of 80 of the largest changes is about 7 MB, under the 8 MiB body cap `json.rs` reads
/// ([`super::json::MAX_BODY_BYTES`]), with room for the page's other members.
pub const PULL_LIMIT: usize = 80;

/// The roles a space member may have (`packages/sync-core/src/log-rules.ts`).
const ROLES: [&str; 5] = ["owner", "admin", "writer", "reader", "emergency"];

/// Why a relay call gave no answer to use. Each carries a fixed code, never the relay's text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failure {
    /// 401 or 403.
    Unauthorized,
    /// 404 on one space's route.
    SpaceMissing,
    /// 410: the space was deleted.
    SpaceDeleted,
    /// 409 on a push: the blind ids (base64url) the relay refused as stale.
    Stale(Vec<String>),
    /// A 422 on a push whose body is `{error:"rejected", problem, index?}` with `problem` one of
    /// `cause-refused` or `wrong-epoch`: the relay's per-change refusal, with the change's index.
    Rejected {
        problem: &'static str,
        index: Option<usize>,
    },
    /// No connection, a timeout, or a 5xx.
    Unreachable,
    /// A reply the protocol does not allow, or a request the relay refused, with a fixed code.
    Refused(&'static str),
}

/// A relay's answer: the body it sent, and the storage generation it named (`Sync-Generation`, or the body's own).
#[derive(Clone, Debug, PartialEq)]
pub struct Reply<T> {
    pub body: T,
    pub generation: Option<String>,
}

/// The caller's account, as `GET /v1/me` gives it.
#[derive(Clone, Debug, PartialEq)]
pub struct Me {
    pub account_id: String,
    /// The signed key bundle the account has, or `None` before its keys are put.
    pub keys: Option<Value>,
    /// True when the relay holds the account's keys back after a restore. A device that has the keys puts its bundle back
    /// first (ADR 0002, decision 11).
    pub keys_held: bool,
    /// The spaces the account is a member of, by id (hex).
    pub spaces: Vec<String>,
}

/// One envelope a log page carries, with its sealed bytes decoded.
#[derive(Clone, Debug, PartialEq)]
pub struct LogEnvelope {
    pub recipient: String,
    pub epoch: i64,
    pub sealed: Vec<u8>,
}

/// One page of the membership log: its entries in order, the envelopes on it, whether more follow, and a deleted
/// space's notice.
#[derive(Clone, Debug, PartialEq)]
pub struct LogPage {
    pub entries: Vec<JsonValue>,
    pub envelopes: Vec<LogEnvelope>,
    pub more: bool,
    pub notice: Option<JsonValue>,
}

/// The seven calls a device makes to its relay (the CLI's `relayClient`).
pub trait RelayPort: Sync {
    /// `GET /v1/me`.
    fn me(&self) -> impl Future<Output = Result<Reply<Me>, Failure>> + Send;
    /// `PUT /v1/me/keys`: the signed key bundle.
    fn put_keys(&self, bundle: &Value) -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
    /// `POST /v1/spaces`: the genesis entry and its envelopes. The reply's generation is the space's.
    fn create_space(&self, body: &Value)
    -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
    /// `GET /v1/spaces/{id}/log`, from the first entry when `after` is `None`, else the entries past it.
    fn read_log(
        &self,
        space: &str,
        after: Option<i64>,
    ) -> impl Future<Output = Result<Reply<LogPage>, Failure>> + Send;
    /// `POST /v1/spaces/{id}/log`: one membership entry with its envelopes.
    fn append_log(
        &self,
        space: &str,
        body: &Value,
    ) -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
    /// `POST /v1/spaces/{id}/pull`: up to `limit` changes after `cursor`, as the relay sent them, checked.
    fn pull(
        &self,
        space: &str,
        cursor: i64,
        limit: usize,
    ) -> impl Future<Output = Result<Reply<JsonValue>, Failure>> + Send;
    /// `POST /v1/spaces/{id}/push`: the batch, all or nothing. The reply has one seq for each change.
    fn push(
        &self,
        space: &str,
        body: &Value,
    ) -> impl Future<Output = Result<Reply<Vec<i64>>, Failure>> + Send;
}

/// The relay over HTTP. It follows no redirect, sends the bearer token and never shows what the relay answered.
pub struct HttpRelay {
    client: reqwest::Client,
    origin: String,
    token: Option<Zeroizing<String>>,
}

/// A request's answer before it is read: the status, the generation header and the body bytes.
pub(super) struct Answer {
    pub(super) status: u16,
    pub(super) generation: Option<String>,
    pub(super) bytes: Vec<u8>,
}

impl HttpRelay {
    /// A relay client for `origin`, which must already be a checked origin (see [`origin_of`]).
    pub fn new(origin: &str, token: Option<&str>) -> Result<Self, &'static str> {
        let client = reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| "relay-client-failed")?;
        Ok(HttpRelay {
            client,
            origin: origin.to_string(),
            token: token.map(|token| Zeroizing::new(token.to_string())),
        })
    }

    pub(super) async fn send(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<&Value>,
    ) -> Result<Answer, Failure> {
        let url = format!("{}{}", self.origin, path);
        let mut request = self
            .client
            .request(method, &url)
            .header(reqwest::header::ACCEPT, "application/json");
        if let Some(token) = &self.token {
            request = request.bearer_auth(token.as_str());
        }
        if let Some(body) = body {
            let bytes = serde_json::to_vec(body).map_err(|_| Failure::Refused("bad-request"))?;
            request = request
                .header(reqwest::header::CONTENT_TYPE, "application/json")
                .body(bytes);
        }
        let mut response = request.send().await.map_err(|_| Failure::Unreachable)?;
        let status = response.status().as_u16();
        let generation = response
            .headers()
            .get("sync-generation")
            .map(|value| String::from_utf8_lossy(value.as_bytes()).into_owned());
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| Failure::Unreachable)? {
            if bytes.len() + chunk.len() > crate::sync::adapter::json::MAX_BODY_BYTES {
                return Err(Failure::Refused("relay-bad-reply"));
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(Answer {
            status,
            generation,
            bytes,
        })
    }
}

/// The reply of a 2xx answer, read by `json.rs`, or the failure its status gives. A 2xx whose present
/// generation is malformed is refused as a whole with `bad-generation`, before its body is read; a non-2xx
/// answer is read by its status alone, and its generation is ignored.
fn read_ok(answer: &Answer, in_space: bool, push: bool) -> Result<JsonValue, Failure> {
    if (200..=299).contains(&answer.status) {
        if let Some(generation) = &answer.generation
            && !is_generation_hex(generation)
        {
            return Err(Failure::Refused("bad-generation"));
        }
        return read_relay_json(&answer.bytes).map_err(Failure::Refused);
    }
    Err(failure_of(answer.status, &answer.bytes, in_space, push))
}

/// The failure a non-2xx status gives. A 409 on a push names the stale blind ids; a 409 naming
/// `not-head` on any other route is the log-behind refusal; a 422 on a push that names a per-change
/// `rejected` problem reaches the adapter as [`Failure::Rejected`].
pub(super) fn failure_of(status: u16, bytes: &[u8], in_space: bool, push: bool) -> Failure {
    match status {
        401 | 403 => Failure::Unauthorized,
        404 if in_space => Failure::SpaceMissing,
        410 => Failure::SpaceDeleted,
        409 if push => stale_of(bytes),
        // A key bundle the relay already holds is at least as new as the one sent (ADR 0002, decision 11).
        409 if error_word_is(bytes, "stale-version") => Failure::Refused("stale-version"),
        409 if error_word_is(bytes, "not-head") => Failure::Refused("not-head"),
        422 if push => rejected_of(bytes),
        500..=599 => Failure::Unreachable,
        _ => Failure::Refused("relay-refused"),
    }
}

/// The per-change refusal a push's 422 names: `{error:"rejected", problem, index?}` with `problem`
/// `cause-refused` or `wrong-epoch`. Every other 422 stays the ordinary `relay-refused`. The problem
/// word is kept only as one of those two fixed codes, never as the relay's text.
fn rejected_of(bytes: &[u8]) -> Failure {
    let Ok(body) = read_relay_json(bytes) else {
        return Failure::Refused("relay-refused");
    };
    if !matches!(body.get("error"), Some(JsonValue::Str(word)) if word == "rejected") {
        return Failure::Refused("relay-refused");
    }
    let problem = match body.get("problem") {
        Some(JsonValue::Str(word)) if word == "cause-refused" => "cause-refused",
        Some(JsonValue::Str(word)) if word == "wrong-epoch" => "wrong-epoch",
        _ => return Failure::Refused("relay-refused"),
    };
    let index = match body.get("index") {
        None => None,
        Some(JsonValue::Int(number)) if *number >= 0 => Some(*number as usize),
        _ => return Failure::Refused("relay-refused"),
    };
    Failure::Rejected { problem, index }
}

/// True when a reply's body names this error word. The word is compared and never kept: the failure it gives carries a
/// fixed code.
pub(super) fn error_word_is(bytes: &[u8], word: &str) -> bool {
    read_relay_json(bytes)
        .is_ok_and(|body| matches!(body.get("error"), Some(JsonValue::Str(text)) if text == word))
}

/// The blind ids a 409 names, or a refusal when its body names none.
fn stale_of(bytes: &[u8]) -> Failure {
    let Ok(body) = read_relay_json(bytes) else {
        return Failure::Refused("relay-bad-reply");
    };
    let Some(JsonValue::Array(items)) = body.get("stale") else {
        return Failure::Refused("relay-bad-reply");
    };
    let mut ids = Vec::with_capacity(items.len());
    for item in items {
        match item {
            JsonValue::Str(text) => ids.push(text.clone()),
            _ => return Failure::Refused("relay-bad-reply"),
        }
    }
    Failure::Stale(ids)
}

/// One lowercase hex digit, as the relay writes them.
fn is_lower_hex(byte: u8) -> bool {
    byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)
}

/// True when `text` is lowercase hex of exactly `bytes` bytes.
pub(super) fn is_hex(text: &str, bytes: usize) -> bool {
    text.len() == 2 * bytes && text.bytes().all(is_lower_hex)
}

/// True when `text` is lowercase hex of at least `bytes` bytes, in whole bytes.
fn is_hex_at_least(text: &str, bytes: usize) -> bool {
    text.len() >= 2 * bytes && text.len() % 2 == 0 && text.bytes().all(is_lower_hex)
}

/// True when `value` is an object whose members are the `required` ones and any of the `optional` ones, and nothing else:
/// the CLI's `z.strictObject`.
pub(super) fn strict(value: &JsonValue, required: &[&str], optional: &[&str]) -> bool {
    let JsonValue::Object(members) = value else {
        return false;
    };
    members
        .iter()
        .all(|(name, _)| required.contains(&name.as_str()) || optional.contains(&name.as_str()))
        && required.iter().all(|name| value.get(name).is_some())
}

/// The text a member holds, when it is a text that is not empty.
fn text_member(value: &JsonValue, name: &str) -> Option<String> {
    match value.get(name) {
        Some(JsonValue::Str(text)) if !text.is_empty() => Some(text.clone()),
        _ => None,
    }
}

/// True when a member is a non-negative integer.
fn natural(value: Option<&JsonValue>) -> bool {
    matches!(value, Some(JsonValue::Int(number)) if *number >= 0)
}

/// True when a member is lowercase hex of exactly `bytes` bytes.
fn hex_member(value: Option<&JsonValue>, bytes: usize) -> bool {
    matches!(value, Some(JsonValue::Str(text)) if is_hex(text, bytes))
}

/// True when a bundle has the shape the CLI's `signedBundleSchema` gives (`apps/cli/src/sync/wire-schemas.ts`): strict
/// objects, a version of at least 1, suite 1, a non-empty account id, 32-byte keys, a signature of 64 bytes, and a wrap of
/// one of the three kinds. Whether the signature verifies is for the engine to check when it opens the bundle.
pub fn check_bundle(bundle: &JsonValue) -> bool {
    if !strict(
        bundle,
        &[
            "version",
            "suite",
            "accountId",
            "publicKeys",
            "encryptedIdentity",
            "wraps",
            "signature",
        ],
        &[],
    ) {
        return false;
    }
    let keys_ok = bundle.get("publicKeys").is_some_and(|keys| {
        strict(keys, &["x25519", "ed25519"], &[])
            && hex_member(keys.get("x25519"), 32)
            && hex_member(keys.get("ed25519"), 32)
    });
    let encrypted_ok = matches!(bundle.get("encryptedIdentity"), Some(JsonValue::Str(text)) if is_hex_at_least(text, 41));
    let wraps_ok = matches!(bundle.get("wraps"), Some(JsonValue::Array(wraps)) if wraps.iter().all(check_wrap));
    matches!(bundle.get("version"), Some(JsonValue::Int(version)) if *version >= 1)
        && matches!(bundle.get("suite"), Some(JsonValue::Int(1)))
        && text_member(bundle, "accountId").is_some()
        && keys_ok
        && encrypted_ok
        && wraps_ok
        && hex_member(bundle.get("signature"), 64)
}

/// One wrap of the account root key, by its kind: a password wrap, a recovery wrap or an emergency kit.
fn check_wrap(wrap: &JsonValue) -> bool {
    let sealed_ok = |value: Option<&JsonValue>| matches!(value, Some(JsonValue::Str(text)) if is_hex_at_least(text, 41));
    match wrap.get("kind") {
        Some(JsonValue::Str(kind)) if kind == "password" => {
            strict(wrap, &["kind", "argon2", "salt", "sealed"], &[])
                && wrap.get("argon2").is_some_and(|argon2| {
                    strict(argon2, &["m", "t", "p"], &[])
                        && natural(argon2.get("m"))
                        && natural(argon2.get("t"))
                        && natural(argon2.get("p"))
                })
                && hex_member(wrap.get("salt"), 16)
                && sealed_ok(wrap.get("sealed"))
        }
        Some(JsonValue::Str(kind)) if kind == "recovery" => {
            strict(wrap, &["kind", "sealed"], &[]) && sealed_ok(wrap.get("sealed"))
        }
        Some(JsonValue::Str(kind)) if kind == "emergency" => {
            strict(wrap, &["kind", "kitId", "sealed"], &[])
                && text_member(wrap, "kitId").is_some()
                && sealed_ok(wrap.get("sealed"))
        }
        _ => false,
    }
}

/// The body of a reply, when the protocol gives it one of this shape.
fn field<'a>(body: &'a JsonValue, name: &str) -> Result<&'a JsonValue, Failure> {
    body.get(name).ok_or(Failure::Refused("relay-bad-reply"))
}

fn text_of(value: &JsonValue) -> Result<String, Failure> {
    match value {
        JsonValue::Str(text) => Ok(text.clone()),
        _ => Err(Failure::Refused("relay-bad-reply")),
    }
}

fn int_of(value: &JsonValue) -> Result<i64, Failure> {
    match value {
        JsonValue::Int(number) if *number >= 0 => Ok(*number),
        _ => Err(Failure::Refused("relay-bad-reply")),
    }
}

pub(super) fn refused_by(failure: crate::sync::core::wire_fields::WireFailure) -> Failure {
    Failure::Refused(failure.code.as_str())
}

/// Reads `GET /v1/me` as the CLI's `meSchema` reads it: the five members exactly, a non-empty account id, a generation of
/// 32 hex or null, a bundle or null, `keys_held`, and the spaces, each a strict object of a 32-hex id and a role.
fn read_me(body: &JsonValue, generation: Option<String>) -> Result<Reply<Me>, Failure> {
    let bad = Failure::Refused("relay-bad-reply");
    if !strict(
        body,
        &["account_id", "generation", "keys", "keys_held", "spaces"],
        &[],
    ) {
        return Err(bad);
    }
    let account_id = text_of(field(body, "account_id")?)?;
    if account_id.is_empty() {
        return Err(bad);
    }
    match body.get("generation") {
        Some(JsonValue::Null) => {}
        Some(JsonValue::Str(text)) if is_hex(text, 16) => {}
        _ => return Err(bad),
    }
    let keys = match body.get("keys") {
        Some(JsonValue::Null) => None,
        Some(bundle) if check_bundle(bundle) => Some(to_serde(bundle)),
        _ => return Err(bad),
    };
    let keys_held = match body.get("keys_held") {
        Some(JsonValue::Bool(held)) => *held,
        _ => return Err(bad),
    };
    let JsonValue::Array(items) = field(body, "spaces")? else {
        return Err(bad);
    };
    let mut spaces = Vec::with_capacity(items.len());
    for item in items {
        if !strict(item, &["space_id", "role"], &[]) {
            return Err(bad);
        }
        let space_id = text_of(field(item, "space_id")?)?;
        let role_ok = matches!(item.get("role"), Some(JsonValue::Str(role)) if ROLES.contains(&role.as_str()));
        if !is_hex(&space_id, 16) || !role_ok {
            return Err(bad);
        }
        spaces.push(space_id);
    }
    Ok(Reply {
        body: Me {
            account_id,
            keys,
            keys_held,
            spaces,
        },
        generation,
    })
}

/// Reads a log page as the CLI's `logPageSchema` reads it: `entries`, `envelopes` and `more`, and a `notice` when there is
/// one. Each envelope is a strict object of its number, its recipient, its epoch and its sealed bytes.
fn read_log_page(body: &JsonValue, generation: Option<String>) -> Result<Reply<LogPage>, Failure> {
    let bad = Failure::Refused("relay-bad-reply");
    if !strict(body, &["entries", "envelopes", "more"], &["notice"]) {
        return Err(bad);
    }
    let JsonValue::Array(entries) = field(body, "entries")? else {
        return Err(bad);
    };
    let JsonValue::Array(envelopes) = field(body, "envelopes")? else {
        return Err(bad);
    };
    let mut decoded = Vec::with_capacity(envelopes.len());
    for envelope in envelopes {
        if !strict(envelope, &["n", "recipient", "epoch", "sealed"], &[])
            || !natural(envelope.get("n"))
        {
            return Err(bad);
        }
        let sealed = from_base64url(&text_of(field(envelope, "sealed")?)?)
            .ok_or(Failure::Refused("bad-encoding"))?;
        decoded.push(LogEnvelope {
            recipient: text_of(field(envelope, "recipient")?)?,
            epoch: match field(envelope, "epoch")? {
                JsonValue::Int(epoch) if *epoch >= 0 => *epoch,
                _ => return Err(bad),
            },
            sealed,
        });
    }
    let more = match field(body, "more")? {
        JsonValue::Bool(more) => *more,
        _ => return Err(bad),
    };
    Ok(Reply {
        body: LogPage {
            entries: entries.clone(),
            envelopes: decoded,
            more,
            notice: body.get("notice").cloned(),
        },
        generation,
    })
}

/// Reads an append's reply: the number of the entry the relay stored, and its head (`{n, head}`, as the CLI reads it).
fn read_appended(body: &JsonValue) -> Result<(), Failure> {
    if !strict(body, &["n", "head"], &[])
        || !natural(body.get("n"))
        || !hex_member(body.get("head"), 32)
    {
        return Err(Failure::Refused("relay-bad-reply"));
    }
    Ok(())
}

/// Reads a key bundle's reply: the version the relay holds (`{version}`).
fn read_version(body: &JsonValue) -> Result<(), Failure> {
    let version_ok = matches!(body.get("version"), Some(JsonValue::Int(version)) if *version >= 1);
    if !strict(body, &["version"], &[]) || !version_ok {
        return Err(Failure::Refused("relay-bad-reply"));
    }
    Ok(())
}

/// Reads a space's creation reply: its generation, 16 bytes of hex (`{generation}`).
fn read_created(body: &JsonValue) -> Result<String, Failure> {
    if !strict(body, &["generation"], &[]) {
        return Err(Failure::Refused("relay-bad-reply"));
    }
    match body.get("generation") {
        Some(JsonValue::Str(text)) if is_hex(text, 16) => Ok(text.clone()),
        _ => Err(Failure::Refused("relay-bad-reply")),
    }
}

/// Reads a push's reply: one seq for each change, in order (`{seqs}`).
fn read_seqs(body: &JsonValue) -> Result<Vec<i64>, Failure> {
    if !strict(body, &["seqs"], &[]) {
        return Err(Failure::Refused("relay-bad-reply"));
    }
    let JsonValue::Array(items) = field(body, "seqs")? else {
        return Err(Failure::Refused("relay-bad-reply"));
    };
    items.iter().map(int_of).collect()
}

impl RelayPort for HttpRelay {
    async fn me(&self) -> Result<Reply<Me>, Failure> {
        let answer = self.send(reqwest::Method::GET, "/v1/me", None).await?;
        let body = read_ok(&answer, false, false)?;
        read_me(&body, answer.generation)
    }

    async fn put_keys(&self, bundle: &Value) -> Result<Reply<()>, Failure> {
        if !check_bundle(&from_serde(bundle)) {
            return Err(Failure::Refused("bad-bundle"));
        }
        let answer = self
            .send(reqwest::Method::PUT, "/v1/me/keys", Some(bundle))
            .await?;
        let body = read_ok(&answer, false, false)?;
        read_version(&body)?;
        Ok(Reply {
            body: (),
            generation: answer.generation,
        })
    }

    async fn create_space(&self, body: &Value) -> Result<Reply<()>, Failure> {
        validate_log_append(&from_serde(body)).map_err(refused_by)?;
        let answer = self
            .send(reqwest::Method::POST, "/v1/spaces", Some(body))
            .await?;
        let reply = read_ok(&answer, false, false)?;
        let generation = read_created(&reply)?;
        Ok(Reply {
            body: (),
            generation: Some(generation),
        })
    }

    async fn read_log(&self, space: &str, after: Option<i64>) -> Result<Reply<LogPage>, Failure> {
        let path = match after {
            Some(after) => format!("/v1/spaces/{space}/log?after={after}"),
            None => format!("/v1/spaces/{space}/log"),
        };
        let answer = self.send(reqwest::Method::GET, &path, None).await?;
        let body = read_ok(&answer, true, false)?;
        read_log_page(&body, answer.generation)
    }

    async fn append_log(&self, space: &str, body: &Value) -> Result<Reply<()>, Failure> {
        validate_log_append(&from_serde(body)).map_err(refused_by)?;
        let answer = self
            .send(
                reqwest::Method::POST,
                &format!("/v1/spaces/{space}/log"),
                Some(body),
            )
            .await?;
        let reply = read_ok(&answer, true, false)?;
        read_appended(&reply)?;
        Ok(Reply {
            body: (),
            generation: answer.generation,
        })
    }

    async fn pull(
        &self,
        space: &str,
        cursor: i64,
        limit: usize,
    ) -> Result<Reply<JsonValue>, Failure> {
        let request = json!({ "cursor": cursor, "limit": limit });
        validate_pull(&from_serde(&request)).map_err(refused_by)?;
        let answer = self
            .send(
                reqwest::Method::POST,
                &format!("/v1/spaces/{space}/pull"),
                Some(&request),
            )
            .await?;
        let body = read_ok(&answer, true, false)?;
        validate_pull_response(&body).map_err(refused_by)?;
        Ok(Reply {
            body,
            generation: answer.generation,
        })
    }

    async fn push(&self, space: &str, body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
        validate_push(&from_serde(body)).map_err(refused_by)?;
        let answer = self
            .send(
                reqwest::Method::POST,
                &format!("/v1/spaces/{space}/push"),
                Some(body),
            )
            .await?;
        let reply = read_ok(&answer, true, true)?;
        let seqs = read_seqs(&reply)?;
        Ok(Reply {
            body: seqs,
            generation: answer.generation,
        })
    }
}

/// The relay origin a text names, checked the way the screens' `relayUrl` (`apps/openjot/src/lib/sync.ts`) checks it:
/// `https` with a host the URL parser takes, or `http` on a home host (loopback, or a private IPv4 address) with an
/// explicit port. The path is empty or `/`, and the text has no whitespace, query, fragment or user info. The screens
/// trim the text and add its scheme before they send it, so this takes the text as it arrives: no trimming and no
/// default scheme. Every refusal is `bad-relay-url`, and the text is never echoed.
pub fn origin_of(text: &str) -> Result<String, &'static str> {
    const BAD: &str = "bad-relay-url";
    if text.is_empty()
        || text
            .chars()
            .any(|c| c.is_whitespace() || matches!(c, '?' | '#' | '@'))
    {
        return Err(BAD);
    }
    let (scheme, rest) = text.split_once("://").ok_or(BAD)?;
    let scheme = scheme.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return Err(BAD);
    }
    let (authority, path) = match rest.find('/') {
        Some(at) => rest.split_at(at),
        None => (rest, ""),
    };
    if !(path.is_empty() || path == "/") {
        return Err(BAD);
    }
    let authority = authority.to_ascii_lowercase();
    let (host, port) = split_port(&authority).ok_or(BAD)?;
    if host.is_empty() || !host.chars().all(host_character) {
        return Err(BAD);
    }
    if scheme == "http" && (port.is_none() || !is_home_host(host)) {
        return Err(BAD);
    }
    let origin = format!("{scheme}://{authority}");
    reqwest::Url::parse(&origin).map_err(|_| BAD)?;
    Ok(origin)
}

/// A character of a host: an ASCII letter, digit, `.`, `_`, `:`, `[`, `]` or `-`, or a non-ASCII character that is
/// neither whitespace nor a control character. Whether the name is a host is for `reqwest::Url::parse` to say.
fn host_character(c: char) -> bool {
    if c.is_ascii() {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '[' | ']' | '-')
    } else {
        !c.is_whitespace() && !c.is_control()
    }
}

/// The host and the port of an authority, or `None` for any other shape. An IPv6 host is in brackets, and only nothing
/// or `:` and digits may follow it. Any other host has at most one `:`, and a port after it is digits.
fn split_port(authority: &str) -> Option<(&str, Option<&str>)> {
    let digits = |text: &str| !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit());
    if authority.starts_with('[') {
        let close = authority.find(']')?;
        let host = &authority[..=close];
        return match &authority[close + 1..] {
            "" => Some((host, None)),
            rest => {
                let port = rest.strip_prefix(':')?;
                digits(port).then_some((host, Some(port)))
            }
        };
    }
    match authority.split_once(':') {
        None => Some((authority, None)),
        Some((host, port)) => (!port.contains(':') && digits(port)).then_some((host, Some(port))),
    }
}

/// Whether `http` may name this host: loopback (exactly `127.0.0.1`, `localhost` or `[::1]`), or an IPv4 address in
/// 10/8, 172.16/12 or 192.168/16. `is_loopback` is not used, because it takes all of 127/8.
fn is_home_host(host: &str) -> bool {
    matches!(host, "127.0.0.1" | "localhost" | "[::1]")
        || host
            .parse::<std::net::Ipv4Addr>()
            .is_ok_and(|ip| ip.is_private())
}

/// The host part of an origin, for the status: the authority without the scheme.
pub fn host_of(origin: &str) -> String {
    origin
        .split_once("://")
        .map_or(origin, |(_, authority)| authority)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::engine::setup;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn an_origin_is_https_or_http_on_a_home_host_with_a_port_and_nothing_else() {
        assert_eq!(
            origin_of("https://sync.example.com"),
            Ok("https://sync.example.com".to_string())
        );
        assert_eq!(
            origin_of("https://sync.example.com/"),
            Ok("https://sync.example.com".to_string())
        );
        assert_eq!(
            origin_of("http://127.0.0.1:8787"),
            Ok("http://127.0.0.1:8787".to_string())
        );
        assert_eq!(
            origin_of("http://[::1]:8787"),
            Ok("http://[::1]:8787".to_string())
        );
        assert_eq!(
            origin_of("HTTPS://Sync.Example.com:443"),
            Ok("https://sync.example.com:443".to_string())
        );
        for refused in [
            "",
            "http://example.com:8787",
            "http://127.0.0.1",
            "https://sync.example.com/path",
            "https://user:pass@sync.example.com",
            "https://sync.example.com?x=1",
            "https://sync.example.com#frag",
            "ftp://sync.example.com",
            "https://",
            "https://sync example.com",
            "https://sync.example.com:port",
        ] {
            assert_eq!(origin_of(refused), Err("bad-relay-url"), "{refused}");
        }
    }

    #[test]
    fn origin_of_takes_the_addresses_the_screens_take_and_refuses_the_rest() {
        for (typed, origin) in [
            ("http://10.0.2.2:8787", "http://10.0.2.2:8787"),
            ("http://10.255.255.255:8787/", "http://10.255.255.255:8787"),
            ("http://192.168.1.5:8787", "http://192.168.1.5:8787"),
            ("http://172.16.0.5:8787", "http://172.16.0.5:8787"),
            ("http://172.31.255.255:80", "http://172.31.255.255:80"),
            ("http://[::1]:8787", "http://[::1]:8787"),
            ("http://LOCALHOST:8787", "http://localhost:8787"),
            ("HTTP://LOCALHOST:8787", "http://localhost:8787"),
            ("https://sync.example.com", "https://sync.example.com"),
            (
                "https://sync.example.com:443/",
                "https://sync.example.com:443",
            ),
            ("https://ตัวอย่าง.com", "https://ตัวอย่าง.com"),
        ] {
            assert_eq!(origin_of(typed), Ok(origin.to_string()), "{typed}");
        }
        for refused in [
            "",
            "   ",
            "ftp://host",
            "http://172.15.0.1:80",
            "http://172.32.0.1:80",
            "http://nas.local:8787",
            "http://nas.home.arpa:8787",
            "http://localhost",
            "http://10.0.2.2",
            "http://[::1]",
            "http://8.8.8.8:80",
            "http://100.64.0.9:8787",
            "http://127.0.0.2:80",
            "http://010.0.0.1:80",
            "http://0x7f.0.0.1:8787",
            "http://999.0.0.1:8787",
            "https://example.com/sync",
            "https://example.com//",
            "https://host:99999",
            "https://999.0.0.1",
            "https://a:b:8787",
            "https://:8787",
            "https://host:",
            "https://[::1",
            "https://[::1]x",
            "https://user@host",
            "https://host?x",
            "https://host#x",
            "https://sync\\admin",
            "https://sync%41.example.com",
        ] {
            assert_eq!(origin_of(refused), Err("bad-relay-url"), "{refused}");
        }
    }

    #[test]
    fn split_port_takes_one_colon_and_brackets_an_ipv6_host() {
        assert_eq!(
            split_port("sync.example.com"),
            Some(("sync.example.com", None))
        );
        assert_eq!(
            split_port("sync.example.com:443"),
            Some(("sync.example.com", Some("443")))
        );
        assert_eq!(split_port("[::1]"), Some(("[::1]", None)));
        assert_eq!(split_port("[::1]:8787"), Some(("[::1]", Some("8787"))));
        for refused in [
            "a:b:8787",
            "a::8787",
            "a:",
            "a:+1",
            "[::1",
            "[::1]8787",
            "[::1]:",
        ] {
            assert_eq!(split_port(refused), None, "{refused}");
        }
    }

    #[test]
    fn a_status_maps_to_its_failure_and_a_conflict_names_its_stale_ids() {
        let stale = br#"{"stale":["AAAA"]}"#;
        assert_eq!(
            failure_of(409, stale, true, true),
            Failure::Stale(vec!["AAAA".to_string()])
        );
        assert_eq!(failure_of(401, b"", true, false), Failure::Unauthorized);
        assert_eq!(failure_of(403, b"", true, false), Failure::Unauthorized);
        assert_eq!(failure_of(404, b"", true, false), Failure::SpaceMissing);
        assert_eq!(failure_of(410, b"", true, false), Failure::SpaceDeleted);
        assert_eq!(failure_of(503, b"", true, false), Failure::Unreachable);
        assert_eq!(
            failure_of(400, b"", true, false),
            Failure::Refused("relay-refused")
        );
        assert_eq!(
            failure_of(409, b"{\"stale\":[1]}", true, true),
            Failure::Refused("relay-bad-reply")
        );
    }

    #[test]
    fn a_not_head_conflict_on_a_log_append_is_the_not_head_refusal_not_a_push_stale() {
        assert_eq!(
            failure_of(
                409,
                br#"{"error":"not-head","n":2,"head":"abab"}"#,
                true,
                false
            ),
            Failure::Refused("not-head")
        );
        // On a push a 409 is still the stale answer, never `not-head`.
        assert_eq!(
            failure_of(409, br#"{"error":"not-head"}"#, true, true),
            Failure::Refused("relay-bad-reply")
        );
    }

    #[test]
    fn a_push_rejected_with_a_cause_or_wrong_epoch_reaches_the_adapter_with_its_index() {
        assert_eq!(
            failure_of(
                422,
                br#"{"error":"rejected","problem":"cause-refused","index":3}"#,
                true,
                true
            ),
            Failure::Rejected {
                problem: "cause-refused",
                index: Some(3)
            }
        );
        assert_eq!(
            failure_of(
                422,
                br#"{"error":"rejected","problem":"wrong-epoch","index":0}"#,
                true,
                true
            ),
            Failure::Rejected {
                problem: "wrong-epoch",
                index: Some(0)
            }
        );
        assert_eq!(
            failure_of(
                422,
                br#"{"error":"rejected","problem":"wrong-epoch"}"#,
                true,
                true
            ),
            Failure::Rejected {
                problem: "wrong-epoch",
                index: None
            }
        );
    }

    #[test]
    fn every_other_unprocessable_answer_stays_the_ordinary_relay_refused() {
        for bytes in [
            br#"{"error":"rejected","problem":"unknown-head","index":1}"#.as_slice(),
            br#"{"error":"rejected","index":1}"#.as_slice(),
            br#"{"error":"rejected","problem":"cause-refused","index":-1}"#.as_slice(),
            br#"{"error":"rejected","problem":"cause-refused","index":"x"}"#.as_slice(),
            br#"{"error":"bad-request"}"#.as_slice(),
            br#"not json"#.as_slice(),
        ] {
            assert_eq!(
                failure_of(422, bytes, true, true),
                Failure::Refused("relay-refused"),
                "{}",
                String::from_utf8_lossy(bytes)
            );
            // Off a push a 422 is never a per-change rejection.
            assert_eq!(
                failure_of(422, bytes, true, false),
                Failure::Refused("relay-refused"),
                "{}",
                String::from_utf8_lossy(bytes)
            );
        }
    }

    #[test]
    fn a_relay_error_word_is_never_kept() {
        let failure = failure_of(400, br#"{"error":"secret-detail"}"#, true, false);
        assert_eq!(failure, Failure::Refused("relay-refused"));
        assert!(!format!("{failure:?}").contains("secret-detail"));
    }

    #[test]
    fn a_two_xx_answer_with_a_malformed_generation_is_refused_as_bad_generation() {
        let uppercase = Answer {
            status: 200,
            generation: Some("AB".repeat(16)),
            bytes: br#"{"version":1}"#.to_vec(),
        };
        assert_eq!(
            read_ok(&uppercase, false, false),
            Err(Failure::Refused("bad-generation"))
        );
        let well_formed = Answer {
            status: 200,
            generation: Some("ab".repeat(16)),
            bytes: br#"{"version":1}"#.to_vec(),
        };
        assert!(read_ok(&well_formed, false, false).is_ok());
        // A non-2xx answer is read by its status alone: its generation is ignored.
        let refused = Answer {
            status: 503,
            generation: Some("AB".repeat(16)),
            bytes: Vec::new(),
        };
        assert_eq!(read_ok(&refused, false, false), Err(Failure::Unreachable));
        let absent = Answer {
            status: 200,
            generation: None,
            bytes: br#"{"version":1}"#.to_vec(),
        };
        assert!(read_ok(&absent, false, false).is_ok());
    }

    #[test]
    fn the_pull_page_asks_for_eighty_changes_under_the_wire_limit_and_the_body_cap() {
        assert_eq!(PULL_LIMIT, 80);
        // A page of the largest changes (the per-change ciphertext limit in base64url, plus a generous 1 KiB of
        // members each)
        // fits under the body cap.
        let largest =
            (crate::sync::core::wire_limits::WIRE_LIMITS.ciphertext_bytes * 4).div_ceil(3) + 1024;
        assert!(PULL_LIMIT * largest < super::super::json::MAX_BODY_BYTES);
        assert!(PULL_LIMIT <= crate::sync::core::wire_limits::WIRE_LIMITS.pull_page);
    }

    #[test]
    fn put_keys_refuses_a_malformed_bundle_before_it_is_sent() {
        // Nothing listens on port 9 here: a bundle that was sent would fail as unreachable, not as refused.
        let relay = HttpRelay::new("http://127.0.0.1:9", None).expect("an HTTP client");
        let outcome = tauri::async_runtime::block_on(relay.put_keys(&json!({ "version": 1 })));
        assert_eq!(outcome.err(), Some(Failure::Refused("bad-bundle")));
    }

    /// A bundle the device itself makes, which the relay must accept.
    fn a_real_bundle() -> Value {
        let mut random = crate::sync::adapter::OsRandom;
        let mut env = crate::sync::engine::Env {
            now_ms: 0,
            random: &mut random,
        };
        setup::turn_on("acct_shape", "correct horse battery", &mut env)
            .unwrap()
            .bundle
    }

    #[test]
    fn a_bundle_the_device_makes_has_the_shape_the_cli_accepts() {
        assert!(check_bundle(&from_serde(&a_real_bundle())));
    }

    #[test]
    fn a_bundle_with_an_extra_member_or_a_short_key_is_refused_before_it_is_sent() {
        let mut extra = a_real_bundle();
        extra["unexpected"] = json!(1);
        assert!(!check_bundle(&from_serde(&extra)));
        let mut short = a_real_bundle();
        short["publicKeys"]["ed25519"] = json!("abcd");
        assert!(!check_bundle(&from_serde(&short)));
        let mut no_account = a_real_bundle();
        no_account["accountId"] = json!("");
        assert!(!check_bundle(&from_serde(&no_account)));
    }

    #[test]
    fn a_me_reply_is_read_only_with_exactly_the_members_the_cli_reads() {
        let space = "ab".repeat(16);
        let valid = json!({
            "account_id": "acct_x",
            "generation": null,
            "keys": null,
            "keys_held": false,
            "spaces": [{ "space_id": space, "role": "owner" }],
        });
        let me = read_me(&from_serde(&valid), None).unwrap();
        assert_eq!(me.body.account_id, "acct_x");
        assert_eq!(me.body.spaces, vec!["ab".repeat(16)]);
        let mut extra = valid.clone();
        extra["extra"] = json!(true);
        assert!(read_me(&from_serde(&extra), None).is_err());
        let mut empty_id = valid.clone();
        empty_id["account_id"] = json!("");
        assert!(read_me(&from_serde(&empty_id), None).is_err());
        let mut short_space = valid.clone();
        short_space["spaces"] = json!([{ "space_id": "ab", "role": "owner" }]);
        assert!(read_me(&from_serde(&short_space), None).is_err());
        let mut bad_role = valid;
        bad_role["spaces"] = json!([{ "space_id": "ab".repeat(16), "role": "root" }]);
        assert!(read_me(&from_serde(&bad_role), None).is_err());
    }

    #[test]
    fn a_log_page_and_the_small_replies_are_read_strictly() {
        let page = json!({ "entries": [], "envelopes": [], "more": false });
        assert!(read_log_page(&from_serde(&page), None).is_ok());
        let mut extra = page.clone();
        extra["extra"] = json!(1);
        assert!(read_log_page(&from_serde(&extra), None).is_err());
        assert!(read_appended(&from_serde(&json!({ "n": 1, "head": "ab".repeat(32) }))).is_ok());
        assert!(read_appended(&from_serde(&json!({ "n": 1, "head": "ab" }))).is_err());
        assert!(read_version(&from_serde(&json!({ "version": 1 }))).is_ok());
        assert!(read_version(&from_serde(&json!({ "version": 0 }))).is_err());
        assert!(read_created(&from_serde(&json!({ "generation": "ab".repeat(16) }))).is_ok());
        assert!(read_created(&from_serde(&json!({ "generation": "ab" }))).is_err());
        assert!(read_seqs(&from_serde(&json!({ "seqs": [1, 2] }))).is_ok());
        assert!(read_seqs(&from_serde(&json!({ "seqs": [1], "x": 2 }))).is_err());
    }

    /// A loopback server that answers each connection with the next canned reply, and counts the connections it accepted.
    /// It serves as many connections as it has replies, so a request the client sends again (after a redirect, say) is
    /// counted and never answered.
    fn serve(replies: Vec<Vec<u8>>) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("a loopback port");
        let origin = format!(
            "http://{}",
            listener.local_addr().expect("the port's address")
        );
        let accepted = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&accepted);
        std::thread::spawn(move || {
            for reply in replies {
                let Ok((mut stream, _)) = listener.accept() else {
                    return;
                };
                counter.fetch_add(1, Ordering::SeqCst);
                let mut head = Vec::new();
                let mut chunk = [0u8; 1024];
                while !head.windows(4).any(|window| window == b"\r\n\r\n") {
                    match stream.read(&mut chunk) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => head.extend_from_slice(&chunk[..n]),
                    }
                }
                // The client may stop reading early, as it does for a body over the cap, so a failed write is not a failure.
                let _ = stream.write_all(&reply);
            }
        });
        (origin, accepted)
    }

    /// One HTTP/1.1 answer that closes its connection, with a status line and a body.
    fn http(status: &str, body: &[u8]) -> Vec<u8> {
        let mut reply = format!(
            "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .into_bytes();
        reply.extend_from_slice(body);
        reply
    }

    /// `GET /v1/me` against a loopback server.
    fn me_over(origin: &str) -> Result<Reply<Me>, Failure> {
        let relay = HttpRelay::new(origin, Some("relay-token")).expect("an HTTP client");
        tauri::async_runtime::block_on(relay.me())
    }

    #[test]
    fn a_me_reply_says_whether_the_relay_holds_the_keys_back() {
        let held = br#"{"account_id":"acct_x","generation":null,"keys":null,"keys_held":true,"spaces":[]}"#;
        let (origin, _) = serve(vec![http("200 OK", held)]);
        let me = me_over(&origin).expect("a strict reply is read");
        assert!(me.body.keys_held);
        assert!(me.body.keys.is_none());
    }

    #[test]
    fn an_unauthorized_or_forbidden_answer_is_the_unauthorized_failure() {
        for status in ["401 Unauthorized", "403 Forbidden"] {
            let (origin, accepted) = serve(vec![http(status, br#"{"error":"unauthorized"}"#)]);
            assert_eq!(
                me_over(&origin).err(),
                Some(Failure::Unauthorized),
                "{status}"
            );
            assert_eq!(accepted.load(Ordering::SeqCst), 1, "{status}");
        }
    }

    #[test]
    fn a_server_error_is_unreachable_over_http() {
        let (origin, _) = serve(vec![http("503 Service Unavailable", b"")]);
        assert_eq!(me_over(&origin).err(), Some(Failure::Unreachable));
    }

    #[test]
    fn a_redirect_is_refused_and_not_followed() {
        let redirect = b"HTTP/1.1 302 Found\r\nLocation: /v1/elsewhere\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        let (origin, accepted) = serve(vec![redirect.to_vec()]);
        assert_eq!(
            me_over(&origin).err(),
            Some(Failure::Refused("relay-refused"))
        );
        assert_eq!(
            accepted.load(Ordering::SeqCst),
            1,
            "the client sent one request"
        );
    }

    #[test]
    fn a_reply_over_the_body_cap_is_refused_before_it_is_read_whole() {
        let body = vec![b' '; crate::sync::adapter::json::MAX_BODY_BYTES + 1];
        let (origin, _) = serve(vec![http("200 OK", &body)]);
        assert_eq!(
            me_over(&origin).err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
    }

    #[test]
    fn a_malformed_or_non_strict_reply_is_a_bad_reply_over_http() {
        let malformed = br#"{"account_id":"acct_x",}"#;
        let (origin, _) = serve(vec![http("200 OK", malformed)]);
        assert_eq!(
            me_over(&origin).err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
        let non_strict = br#"{"account_id":"acct_x","generation":null,"keys":null,"keys_held":false,"spaces":[],"extra":1}"#;
        let (origin, _) = serve(vec![http("200 OK", non_strict)]);
        assert_eq!(
            me_over(&origin).err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
    }

    #[test]
    fn a_key_put_refused_as_stale_is_the_stale_version_code_and_other_conflicts_are_not() {
        assert_eq!(
            failure_of(
                409,
                br#"{"error":"stale-version","version":2}"#,
                false,
                false
            ),
            Failure::Refused("stale-version")
        );
        assert_eq!(
            failure_of(409, br#"{"error":"space-exists"}"#, false, false),
            Failure::Refused("relay-refused")
        );
        assert_eq!(
            failure_of(409, b"not json", false, false),
            Failure::Refused("relay-refused")
        );
    }
}
