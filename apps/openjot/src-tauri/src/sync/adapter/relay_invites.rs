//! The relay's invite routes (ADR 0010, decision 4): the calls a device makes to register an invite, read a space's open
//! invites with their join requests, decline or cancel an invite, and send, read and clear a join request. [`InviteRelay`]
//! extends [`RelayPort`], so the space's own seven calls in `relay.rs` do not change. The HTTP relay implements it here on
//! the same `send`, status mapping and strict readers as `relay.rs`. Every body is checked before it is sent, and every
//! reply is checked by the core's validators before it is returned; a reply that fails them is `relay-bad-reply`.

use std::future::Future;

use serde_json::Value;

use super::json::read_relay_json;
use super::relay::{
    Answer, Failure, HttpRelay, RelayPort, Reply, error_word_is, failure_of, is_hex, refused_by,
    strict,
};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_invite::{
    InviteListing, validate_invite_create, validate_invites_response, validate_join_status,
};
use crate::sync::core::wire_join::validate_join_request;
use crate::sync::engine::state::is_generation_hex;

/// The invite the relay stored for a registration: its id, and the expiry the relay kept, which is the earlier of the
/// requested expiry and seven days from the relay's clock (ADR 0010, decision 4).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CreatedInvite {
    pub invite_id: String,
    pub expires_at: i64,
}

/// The conflicts ADR 0010 names, each by the error word its 409 carries. A word is compared and never kept: the failure
/// gives the fixed code.
const CONFLICTS: [&str; 4] = [
    "invite-exists",
    "too-many-invites",
    "already-member",
    "invite-used",
];

/// The calls a device makes to the invite routes of a space (ADR 0010, decision 4). A body is checked before it is sent,
/// and a reply after it arrives.
pub trait InviteRelay: RelayPort {
    /// `POST /v1/spaces/{id}/invites`: registers an invite. The reply is the id the relay stored and its expiry.
    fn create_invite(
        &self,
        space: &str,
        body: &Value,
    ) -> impl Future<Output = Result<Reply<CreatedInvite>, Failure>> + Send;
    /// `GET /v1/spaces/{id}/invites`: the space's open invites, each with its join request when one waits.
    fn list_invites(
        &self,
        space: &str,
    ) -> impl Future<Output = Result<Reply<Vec<InviteListing>>, Failure>> + Send;
    /// `DELETE /v1/spaces/{id}/invites/{invite_id}`: declines or cancels an invite.
    fn delete_invite(
        &self,
        space: &str,
        invite_id: &str,
    ) -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
    /// `POST /v1/spaces/{id}/invites/{invite_id}/join`: sends a join request, which the relay answers as `pending`.
    fn post_join(
        &self,
        space: &str,
        invite_id: &str,
        body: &Value,
    ) -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
    /// `GET /v1/spaces/{id}/invites/{invite_id}/join`: the caller's own request, `pending` while it waits.
    fn get_join(
        &self,
        space: &str,
        invite_id: &str,
    ) -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
    /// `DELETE /v1/spaces/{id}/invites/{invite_id}/join`: clears a pending request and keeps the invite open.
    fn delete_join(
        &self,
        space: &str,
        invite_id: &str,
    ) -> impl Future<Output = Result<Reply<()>, Failure>> + Send;
}

impl InviteRelay for HttpRelay {
    async fn create_invite(
        &self,
        space: &str,
        body: &Value,
    ) -> Result<Reply<CreatedInvite>, Failure> {
        validate_invite_create(Some(&from_serde(body))).map_err(refused_by)?;
        let answer = self
            .send(
                reqwest::Method::POST,
                &format!("/v1/spaces/{space}/invites"),
                Some(body),
            )
            .await?;
        // A 403 here refuses the caller by role, not by token (ADR 0010, decision 4).
        if answer.status == 403 {
            return Err(Failure::Refused("not-allowed"));
        }
        let reply = read_invite_ok(&answer, false)?;
        let created = read_created_invite(&reply)?;
        // The reply must name the invite that was registered, not another.
        if body.get("invite_id").and_then(Value::as_str) != Some(created.invite_id.as_str()) {
            return Err(Failure::Refused("relay-bad-reply"));
        }
        Ok(Reply {
            body: created,
            generation: answer.generation,
        })
    }

    async fn list_invites(&self, space: &str) -> Result<Reply<Vec<InviteListing>>, Failure> {
        let answer = self
            .send(
                reqwest::Method::GET,
                &format!("/v1/spaces/{space}/invites"),
                None,
            )
            .await?;
        if answer.status == 403 {
            return Err(Failure::Refused("not-allowed"));
        }
        let reply = read_invite_ok(&answer, false)?;
        let listing = validate_invites_response(Some(&reply))
            .map_err(|_| Failure::Refused("relay-bad-reply"))?;
        Ok(Reply {
            body: listing,
            generation: answer.generation,
        })
    }

    async fn delete_invite(&self, space: &str, invite_id: &str) -> Result<Reply<()>, Failure> {
        let answer = self
            .send(
                reqwest::Method::DELETE,
                &format!("/v1/spaces/{space}/invites/{invite_id}"),
                None,
            )
            .await?;
        if answer.status == 403 {
            return Err(Failure::Refused("not-allowed"));
        }
        let reply = read_invite_ok(&answer, true)?;
        read_deleted(&reply)?;
        Ok(Reply {
            body: (),
            generation: answer.generation,
        })
    }

    async fn post_join(
        &self,
        space: &str,
        invite_id: &str,
        body: &Value,
    ) -> Result<Reply<()>, Failure> {
        validate_join_request(Some(&from_serde(body))).map_err(refused_by)?;
        let answer = self
            .send(
                reqwest::Method::POST,
                &format!("/v1/spaces/{space}/invites/{invite_id}/join"),
                Some(body),
            )
            .await?;
        // The account in a join must be the caller (ADR 0010, decision 4): a 403 names that, not a bad token.
        if answer.status == 403 {
            return Err(Failure::Refused("account-not-caller"));
        }
        let reply = read_invite_ok(&answer, true)?;
        validate_join_status(Some(&reply)).map_err(|_| Failure::Refused("relay-bad-reply"))?;
        Ok(Reply {
            body: (),
            generation: answer.generation,
        })
    }

    async fn get_join(&self, space: &str, invite_id: &str) -> Result<Reply<()>, Failure> {
        let answer = self
            .send(
                reqwest::Method::GET,
                &format!("/v1/spaces/{space}/invites/{invite_id}/join"),
                None,
            )
            .await?;
        let reply = read_invite_ok(&answer, true)?;
        validate_join_status(Some(&reply)).map_err(|_| Failure::Refused("relay-bad-reply"))?;
        Ok(Reply {
            body: (),
            generation: answer.generation,
        })
    }

    async fn delete_join(&self, space: &str, invite_id: &str) -> Result<Reply<()>, Failure> {
        let answer = self
            .send(
                reqwest::Method::DELETE,
                &format!("/v1/spaces/{space}/invites/{invite_id}/join"),
                None,
            )
            .await?;
        let reply = read_invite_ok(&answer, true)?;
        read_deleted(&reply)?;
        Ok(Reply {
            body: (),
            generation: answer.generation,
        })
    }
}

/// The failure a non-2xx answer of an invite route gives (ADR 0010, decision 4). A 409 names its conflict. A 404 on a route
/// that names an invite means that invite, or its join request, is not there, and it says nothing about a space. Every other
/// answer is the space routes' own mapping (`failure_of`).
fn invite_failure_of(answer: &Answer, names_invite: bool) -> Failure {
    if answer.status == 409 {
        if let Some(word) = CONFLICTS
            .into_iter()
            .find(|word| error_word_is(&answer.bytes, word))
        {
            return Failure::Refused(word);
        }
    }
    if answer.status == 404 && names_invite {
        return Failure::Refused("invite-missing");
    }
    failure_of(answer.status, &answer.bytes, true, false)
}

/// The JSON of a 2xx answer, read by `json.rs`, or the failure the answer's status gives. A 2xx whose present
/// generation is malformed is refused as a whole with `bad-generation`, as in `read_ok`; a non-2xx answer is
/// read by its status alone, and its generation is ignored.
fn read_invite_ok(answer: &Answer, names_invite: bool) -> Result<JsonValue, Failure> {
    if (200..=299).contains(&answer.status) {
        if let Some(generation) = &answer.generation
            && !is_generation_hex(generation)
        {
            return Err(Failure::Refused("bad-generation"));
        }
        return read_relay_json(&answer.bytes).map_err(Failure::Refused);
    }
    Err(invite_failure_of(answer, names_invite))
}

/// Reads a registration's reply: exactly `invite_id` (16 bytes of hex) and `expires_at` (a positive whole number).
fn read_created_invite(body: &JsonValue) -> Result<CreatedInvite, Failure> {
    if !strict(body, &["invite_id", "expires_at"], &[]) {
        return Err(Failure::Refused("relay-bad-reply"));
    }
    let invite_id = match body.get("invite_id") {
        Some(JsonValue::Str(text)) if is_hex(text, 16) => text.clone(),
        _ => return Err(Failure::Refused("relay-bad-reply")),
    };
    let expires_at = match body.get("expires_at") {
        Some(JsonValue::Int(at)) if *at > 0 => *at,
        _ => return Err(Failure::Refused("relay-bad-reply")),
    };
    Ok(CreatedInvite {
        invite_id,
        expires_at,
    })
}

/// Reads a delete's reply: exactly `{deleted: true}`.
fn read_deleted(body: &JsonValue) -> Result<(), Failure> {
    if strict(body, &["deleted"], &[]) && matches!(body.get("deleted"), Some(JsonValue::Bool(true)))
    {
        Ok(())
    } else {
        Err(Failure::Refused("relay-bad-reply"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::core::bytes::FixedRandom;
    use crate::sync::core::invite::make_join_request;
    use crate::sync::core::log_state::PublicKeys;
    use serde_json::json;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc::{Receiver, channel};

    const SPACE: &str = "d217bfb964594d4ba7ec4c4332e6e8ee";
    const INVITE: &str = "00112233445566778899aabbccddeeff";
    const SECRET_HEX: &str = "c67097c215087584c26984b0ec99e79a3c177fc01c84b664a29a87e91864e849";

    /// One request as the loopback server received it: its method, its path and its body.
    type Received = (String, String, String);

    /// A loopback server that answers each connection with the next canned reply, and reports each request it reads.
    fn serve(replies: Vec<Vec<u8>>) -> (String, Receiver<Received>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("a loopback port");
        let origin = format!("http://{}", listener.local_addr().expect("the address"));
        let (sent, received) = channel();
        std::thread::spawn(move || {
            for reply in replies {
                let Ok((mut stream, _)) = listener.accept() else {
                    return;
                };
                let mut data = Vec::new();
                let mut chunk = [0u8; 1024];
                let head_end = loop {
                    if let Some(at) = data.windows(4).position(|window| window == b"\r\n\r\n") {
                        break at + 4;
                    }
                    match stream.read(&mut chunk) {
                        Ok(0) | Err(_) => break data.len(),
                        Ok(n) => data.extend_from_slice(&chunk[..n]),
                    }
                };
                let head = String::from_utf8_lossy(&data[..head_end]).to_string();
                let length: usize = head
                    .lines()
                    .find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .and_then(|value| value.trim().parse().ok())
                    })
                    .unwrap_or(0);
                while data.len() < head_end + length {
                    match stream.read(&mut chunk) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => data.extend_from_slice(&chunk[..n]),
                    }
                }
                let body = String::from_utf8_lossy(&data[head_end..]).to_string();
                let mut line = head.lines().next().unwrap_or("").split_whitespace();
                let method = line.next().unwrap_or("").to_string();
                let path = line.next().unwrap_or("").to_string();
                let _ = sent.send((method, path, body));
                let _ = stream.write_all(&reply);
            }
        });
        (origin, received)
    }

    /// One HTTP/1.1 answer that closes its connection.
    fn http(status: &str, body: &str) -> Vec<u8> {
        format!(
            "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .into_bytes()
    }

    /// A join request for the invitee `account`, made by the core with fixed randomness.
    fn join_body(account: &str) -> Value {
        let keys = PublicKeys {
            x25519: "28301a687219629ddcf8fbc6003eac3113b26a5b5512f2e9a41954236f376962".to_string(),
            ed25519: "c23ba039dfecb7cb615567d4d9d978fd31d38d76601c83e483d3289af775fad3".to_string(),
        };
        let secret = crate::sync::core::bytes::from_hex(SECRET_HEX).expect("a secret");
        let mut random = FixedRandom::new(&[0x5a; 24]);
        let request = make_join_request(&secret, SPACE, account, &keys, "Bo", &mut random)
            .expect("a join request");
        json!({
            "account_id": request.account_id,
            "public_keys": { "x25519": request.public_keys.x25519, "ed25519": request.public_keys.ed25519 },
            "mac": request.mac,
            "card": request.card,
        })
    }

    fn block<T>(future: impl Future<Output = T>) -> T {
        tauri::async_runtime::block_on(future)
    }

    fn relay_over(origin: &str) -> HttpRelay {
        HttpRelay::new(origin, Some("relay-token")).expect("an HTTP client")
    }

    #[test]
    fn a_registration_posts_its_body_and_reads_the_id_and_expiry_the_relay_kept() {
        let body =
            json!({ "invite_id": INVITE, "role": "writer", "expires_at": 1_800_000_000_000i64 });
        let reply = json!({ "invite_id": INVITE, "expires_at": 1_800_000_000_000i64 });
        let (origin, received) = serve(vec![http("200 OK", &reply.to_string())]);
        let made = block(relay_over(&origin).create_invite(SPACE, &body))
            .expect("the invite is registered");
        assert_eq!(made.body.invite_id, INVITE);
        assert_eq!(made.body.expires_at, 1_800_000_000_000);
        let (method, path, sent) = received.recv().expect("one request");
        assert_eq!(
            (method.as_str(), path.as_str()),
            ("POST", format!("/v1/spaces/{SPACE}/invites").as_str())
        );
        assert_eq!(serde_json::from_str::<Value>(&sent).unwrap(), body);
    }

    #[test]
    fn a_registration_that_the_rules_refuse_is_never_sent_and_a_bad_reply_is_refused() {
        // A role an invite cannot grant, and an expiry that is not a number.
        let (origin, received) = serve(vec![]);
        let refused = block(relay_over(&origin).create_invite(
            SPACE,
            &json!({ "invite_id": INVITE, "role": "emergency", "expires_at": 1 }),
        ));
        assert!(refused.is_err());
        assert!(received.try_recv().is_err(), "nothing was sent");

        // A reply with an extra member is not the reply the relay makes.
        let extra = json!({ "invite_id": INVITE, "expires_at": 5, "x": 1 });
        let (origin, _) = serve(vec![http("200 OK", &extra.to_string())]);
        assert_eq!(
            block(relay_over(&origin).create_invite(
                SPACE,
                &json!({ "invite_id": INVITE, "role": "writer", "expires_at": 5 }),
            ))
            .err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
    }

    #[test]
    fn a_registration_conflict_gives_its_named_code_and_a_missing_space_is_the_space_failure() {
        let body = json!({ "invite_id": INVITE, "role": "reader", "expires_at": 5 });
        for (status, word, code) in [
            ("409 Conflict", "invite-exists", "invite-exists"),
            ("409 Conflict", "too-many-invites", "too-many-invites"),
        ] {
            let (origin, _) = serve(vec![http(status, &format!(r#"{{"error":"{word}"}}"#))]);
            assert_eq!(
                block(relay_over(&origin).create_invite(SPACE, &body)).err(),
                Some(Failure::Refused(code))
            );
        }
        let (origin, _) = serve(vec![http("404 Not Found", r#"{"error":"not-found"}"#)]);
        assert_eq!(
            block(relay_over(&origin).create_invite(SPACE, &body)).err(),
            Some(Failure::SpaceMissing)
        );
        let (origin, _) = serve(vec![http("400 Bad Request", r#"{"error":"expired"}"#)]);
        assert_eq!(
            block(relay_over(&origin).create_invite(SPACE, &body)).err(),
            Some(Failure::Refused("relay-refused"))
        );
    }

    #[test]
    fn a_listing_is_read_with_each_request_and_a_bad_listing_is_refused() {
        let request = join_body("acc-bo");
        let listing = json!({ "invites": [{
            "invite_id": INVITE,
            "role": "writer",
            "expires_at": 9,
            "created_by": "acc-ana",
            "request": { "account_id": request["account_id"], "public_keys": request["public_keys"],
                "mac": request["mac"], "card": request["card"], "received_at": 7 }
        }] });
        let (origin, received) = serve(vec![http("200 OK", &listing.to_string())]);
        let invites = block(relay_over(&origin).list_invites(SPACE)).expect("the listing is read");
        assert_eq!(invites.body.len(), 1);
        assert_eq!(invites.body[0].invite_id, INVITE);
        assert_eq!(
            invites.body[0]
                .request
                .as_ref()
                .map(|item| item.received_at),
            Some(7)
        );
        let (method, path, _) = received.recv().expect("one request");
        assert_eq!(
            (method.as_str(), path.as_str()),
            ("GET", format!("/v1/spaces/{SPACE}/invites").as_str())
        );

        // More than the twenty open invites a space holds is not a listing the relay makes.
        let too_many = json!({ "invites": vec![json!({"invite_id": INVITE, "role": "writer", "expires_at": 9, "created_by": "a", "request": null}); 21] });
        let (origin, _) = serve(vec![http("200 OK", &too_many.to_string())]);
        assert_eq!(
            block(relay_over(&origin).list_invites(SPACE)).err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
    }

    #[test]
    fn a_delete_of_an_invite_is_deleted_true_and_a_missing_invite_is_invite_missing() {
        let (origin, received) = serve(vec![http("200 OK", r#"{"deleted":true}"#)]);
        block(relay_over(&origin).delete_invite(SPACE, INVITE)).expect("the invite is deleted");
        let (method, path, _) = received.recv().expect("one request");
        assert_eq!(
            (method.as_str(), path.as_str()),
            (
                "DELETE",
                format!("/v1/spaces/{SPACE}/invites/{INVITE}").as_str()
            )
        );

        let (origin, _) = serve(vec![http("200 OK", r#"{"deleted":false}"#)]);
        assert_eq!(
            block(relay_over(&origin).delete_invite(SPACE, INVITE)).err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
        let (origin, _) = serve(vec![http("404 Not Found", r#"{"error":"not-found"}"#)]);
        assert_eq!(
            block(relay_over(&origin).delete_invite(SPACE, INVITE)).err(),
            Some(Failure::Refused("invite-missing"))
        );
    }

    #[test]
    fn a_join_request_is_posted_with_its_body_and_its_refusals_are_named() {
        let body = join_body("acc-bo");
        let (origin, received) = serve(vec![http("200 OK", r#"{"status":"pending"}"#)]);
        block(relay_over(&origin).post_join(SPACE, INVITE, &body)).expect("the request is pending");
        let (method, path, sent) = received.recv().expect("one request");
        assert_eq!(
            (method.as_str(), path.as_str()),
            (
                "POST",
                format!("/v1/spaces/{SPACE}/invites/{INVITE}/join").as_str()
            )
        );
        assert_eq!(serde_json::from_str::<Value>(&sent).unwrap(), body);

        for (status, word, code) in [
            ("409 Conflict", "invite-used", "invite-used"),
            ("409 Conflict", "already-member", "already-member"),
        ] {
            let (origin, _) = serve(vec![http(status, &format!(r#"{{"error":"{word}"}}"#))]);
            assert_eq!(
                block(relay_over(&origin).post_join(SPACE, INVITE, &body)).err(),
                Some(Failure::Refused(code))
            );
        }
        let (origin, _) = serve(vec![http("403 Forbidden", r#"{"error":"forbidden"}"#)]);
        assert_eq!(
            block(relay_over(&origin).post_join(SPACE, INVITE, &body)).err(),
            Some(Failure::Refused("account-not-caller"))
        );
        let (origin, _) = serve(vec![http("404 Not Found", r#"{"error":"not-found"}"#)]);
        assert_eq!(
            block(relay_over(&origin).post_join(SPACE, INVITE, &body)).err(),
            Some(Failure::Refused("invite-missing"))
        );
    }

    #[test]
    fn a_join_request_that_is_malformed_is_never_sent() {
        let mut body = join_body("acc-bo");
        body.as_object_mut().unwrap().remove("mac");
        let (origin, received) = serve(vec![]);
        assert!(block(relay_over(&origin).post_join(SPACE, INVITE, &body)).is_err());
        assert!(
            received.try_recv().is_err(),
            "a malformed request is refused before it is sent"
        );
    }

    #[test]
    fn a_join_status_is_pending_only_and_a_join_is_read_or_cleared() {
        let (origin, received) = serve(vec![
            http("200 OK", r#"{"status":"pending"}"#),
            http("200 OK", r#"{"status":"done"}"#),
            http("404 Not Found", r#"{"error":"not-found"}"#),
            http("200 OK", r#"{"deleted":true}"#),
        ]);
        let relay = relay_over(&origin);
        block(relay.get_join(SPACE, INVITE)).expect("pending is read");
        assert_eq!(
            block(relay.get_join(SPACE, INVITE)).err(),
            Some(Failure::Refused("relay-bad-reply")),
            "only pending is a join status"
        );
        assert_eq!(
            block(relay.get_join(SPACE, INVITE)).err(),
            Some(Failure::Refused("invite-missing")),
            "a request that is not there"
        );
        block(relay.delete_join(SPACE, INVITE)).expect("the request is cleared");
        let (method, path, _) = received.recv().expect("the first request");
        assert_eq!(
            (method.as_str(), path.as_str()),
            (
                "GET",
                format!("/v1/spaces/{SPACE}/invites/{INVITE}/join").as_str()
            )
        );
    }

    #[test]
    fn a_registration_reply_naming_another_invite_is_refused() {
        let body =
            json!({ "invite_id": INVITE, "role": "writer", "expires_at": 1_800_000_000_000i64 });
        let reply = json!({ "invite_id": "ffffffffffffffffffffffffffffffff", "expires_at": 5 });
        let (origin, _) = serve(vec![http("200 OK", &reply.to_string())]);
        assert_eq!(
            block(relay_over(&origin).create_invite(SPACE, &body)).err(),
            Some(Failure::Refused("relay-bad-reply"))
        );
    }

    #[test]
    fn a_forbidden_on_create_list_and_delete_invite_is_not_allowed() {
        let forbidden = http("403 Forbidden", r#"{"error":"forbidden"}"#);
        let (origin, _) = serve(vec![forbidden.clone(), forbidden.clone(), forbidden]);
        let relay = relay_over(&origin);
        let body = json!({ "invite_id": INVITE, "role": "writer", "expires_at": 5 });
        assert_eq!(
            block(relay.create_invite(SPACE, &body)).err(),
            Some(Failure::Refused("not-allowed"))
        );
        assert_eq!(
            block(relay.list_invites(SPACE)).err(),
            Some(Failure::Refused("not-allowed"))
        );
        assert_eq!(
            block(relay.delete_invite(SPACE, INVITE)).err(),
            Some(Failure::Refused("not-allowed"))
        );
    }
}
