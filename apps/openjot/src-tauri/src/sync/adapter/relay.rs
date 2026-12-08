//! The relay (`docs/sync-adapter.md`, "The relay"). `RelayPort` has the seven calls a device makes; `HttpRelay` makes them
//! over HTTP with reqwest, and the tests make them on an in-memory relay. Every request body is checked with core's wire
//! validators before it is sent, and every reply is read by `json.rs` and checked before it is returned. A relay's own
//! error word is never kept: each failure is a [`Failure`] with a fixed code.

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

/// How long one request may take before the relay is unreachable.
pub const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// The pull page size the engine asks for (the wire limit is 200 changes; the CLI asks for 500 too).
pub const PULL_LIMIT: usize = 500;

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
struct Answer {
    status: u16,
    generation: Option<String>,
    bytes: Vec<u8>,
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

    async fn send(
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
            .and_then(|value| value.to_str().ok())
            .and_then(generation_of);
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

/// The reply of a 2xx answer, read by `json.rs`, or the failure its status gives.
fn read_ok(answer: &Answer, in_space: bool, push: bool) -> Result<JsonValue, Failure> {
    if (200..=299).contains(&answer.status) {
        return read_relay_json(&answer.bytes).map_err(Failure::Refused);
    }
    Err(failure_of(answer.status, &answer.bytes, in_space, push))
}

/// The failure a non-2xx status gives. A 409 on a push names the stale blind ids; any other 409 is a refusal.
fn failure_of(status: u16, bytes: &[u8], in_space: bool, push: bool) -> Failure {
    match status {
        401 | 403 => Failure::Unauthorized,
        404 if in_space => Failure::SpaceMissing,
        410 => Failure::SpaceDeleted,
        409 if push => stale_of(bytes),
        500..=599 => Failure::Unreachable,
        _ => Failure::Refused("relay-refused"),
    }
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

/// A relay's generation as lowercase hex, or `None` when the header is absent or not hex.
fn generation_of(text: &str) -> Option<String> {
    (!text.is_empty() && text.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .then(|| text.to_ascii_lowercase())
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

fn refused_by(failure: crate::sync::core::wire_fields::WireFailure) -> Failure {
    Failure::Refused(failure.code.as_str())
}

impl RelayPort for HttpRelay {
    async fn me(&self) -> Result<Reply<Me>, Failure> {
        let answer = self.send(reqwest::Method::GET, "/v1/me", None).await?;
        let body = read_ok(&answer, false, false)?;
        let account_id = text_of(field(&body, "account_id")?)?;
        if account_id.is_empty() {
            return Err(Failure::Refused("relay-bad-reply"));
        }
        let keys = match body.get("keys") {
            None | Some(JsonValue::Null) => None,
            Some(bundle) => Some(to_serde(bundle)),
        };
        let mut spaces = Vec::new();
        if let JsonValue::Array(items) = field(&body, "spaces")? {
            for item in items {
                spaces.push(text_of(field(item, "space_id")?)?);
            }
        } else {
            return Err(Failure::Refused("relay-bad-reply"));
        }
        Ok(Reply {
            body: Me {
                account_id,
                keys,
                spaces,
            },
            generation: answer.generation,
        })
    }

    async fn put_keys(&self, bundle: &Value) -> Result<Reply<()>, Failure> {
        let answer = self
            .send(reqwest::Method::PUT, "/v1/me/keys", Some(bundle))
            .await?;
        let body = read_ok(&answer, false, false)?;
        int_of(field(&body, "version")?)?;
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
        let generation = generation_of(&text_of(field(&reply, "generation")?)?)
            .ok_or(Failure::Refused("relay-bad-reply"))?;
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
        let JsonValue::Array(entries) = field(&body, "entries")? else {
            return Err(Failure::Refused("relay-bad-reply"));
        };
        let JsonValue::Array(envelopes) = field(&body, "envelopes")? else {
            return Err(Failure::Refused("relay-bad-reply"));
        };
        let mut decoded = Vec::with_capacity(envelopes.len());
        for envelope in envelopes {
            let sealed = from_base64url(&text_of(field(envelope, "sealed")?)?)
                .ok_or(Failure::Refused("bad-encoding"))?;
            decoded.push(LogEnvelope {
                recipient: text_of(field(envelope, "recipient")?)?,
                epoch: match field(envelope, "epoch")? {
                    JsonValue::Int(epoch) => *epoch,
                    _ => return Err(Failure::Refused("relay-bad-reply")),
                },
                sealed,
            });
        }
        let more = match field(&body, "more")? {
            JsonValue::Bool(more) => *more,
            _ => return Err(Failure::Refused("relay-bad-reply")),
        };
        Ok(Reply {
            body: LogPage {
                entries: entries.clone(),
                envelopes: decoded,
                more,
                notice: body.get("notice").cloned(),
            },
            generation: answer.generation,
        })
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
        int_of(field(&reply, "n")?)?;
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
        let JsonValue::Array(items) = field(&reply, "seqs")? else {
            return Err(Failure::Refused("relay-bad-reply"));
        };
        let seqs = items
            .iter()
            .map(int_of)
            .collect::<Result<Vec<i64>, Failure>>()?;
        Ok(Reply {
            body: seqs,
            generation: answer.generation,
        })
    }
}

/// The relay origin a text names, checked as the CLI checks `--relay`: `https`, or `http` on a loopback host with a
/// port. No path other than `/`, no query, no fragment, no user info and no whitespace. The text is never echoed.
pub fn origin_of(text: &str) -> Result<String, &'static str> {
    const BAD: &str = "bad-relay-url";
    if text.is_empty()
        || text.chars().any(char::is_whitespace)
        || text.contains('?')
        || text.contains('#')
    {
        return Err(BAD);
    }
    let (scheme, rest) = text.split_once("://").ok_or(BAD)?;
    let (authority, path) = match rest.find('/') {
        Some(at) => rest.split_at(at),
        None => (rest, ""),
    };
    if !(path.is_empty() || path == "/") || authority.is_empty() || authority.contains('@') {
        return Err(BAD);
    }
    let scheme = scheme.to_ascii_lowercase();
    let authority = authority.to_ascii_lowercase();
    let (host, port) = split_port(&authority).ok_or(BAD)?;
    if host.is_empty() {
        return Err(BAD);
    }
    match scheme.as_str() {
        "https" => Ok(format!("https://{authority}")),
        "http" if port.is_some() && matches!(host, "127.0.0.1" | "localhost" | "[::1]") => {
            Ok(format!("http://{authority}"))
        }
        _ => Err(BAD),
    }
}

/// The host and the port of an authority. An IPv6 host is in brackets. A port must be digits.
fn split_port(authority: &str) -> Option<(&str, Option<&str>)> {
    if authority.starts_with('[') {
        let close = authority.find(']')?;
        let host = &authority[..=close];
        return match &authority[close + 1..] {
            "" => Some((host, None)),
            rest => {
                let port = rest.strip_prefix(':')?;
                (!port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()))
                    .then_some((host, Some(port)))
            }
        };
    }
    match authority.rsplit_once(':') {
        Some((host, port)) => (!port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()))
            .then_some((host, Some(port))),
        None => Some((authority, None)),
    }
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

    #[test]
    fn an_origin_is_https_or_loopback_http_with_a_port_and_nothing_else() {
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
    fn a_relay_error_word_is_never_kept() {
        let failure = failure_of(400, br#"{"error":"secret-detail"}"#, true, false);
        assert_eq!(failure, Failure::Refused("relay-refused"));
        assert!(!format!("{failure:?}").contains("secret-detail"));
    }

    #[test]
    fn a_generation_header_is_lowercase_hex_or_nothing() {
        assert_eq!(generation_of("ABCD"), Some("abcd".to_string()));
        assert_eq!(generation_of("xyz"), None);
        assert_eq!(generation_of(""), None);
    }
}
