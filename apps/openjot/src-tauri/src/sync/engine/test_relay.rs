//! An in-memory relay for the engine's exchange tests (OpenJot ADR 0024, decision 6; root ADR 0008, layer 3). It
//! keeps what the relay keeps: the signed log with its envelopes, the signed key bundle, and the latest change for
//! each blind id with the seq it was given. Each request is checked with the wire rules the relay applies
//! (`validate_log_append`, `validate_push`, `validate_pull`), so a body the engine builds must pass them here.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::sync::core::base64url::to_base64url;
use crate::sync::core::log_envelopes::Envelope;
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::core::wire_log::validate_log_append;
use crate::sync::core::wire_pull::validate_pull;
use crate::sync::core::wire_push::validate_push;

/// A change the relay keeps for one blind id: its seq, its author, and the fields a pull sends.
#[derive(Clone, Debug)]
struct Stored {
    seq: i64,
    author: String,
    epoch: i64,
    log_head: Vec<u8>,
    ciphertext: Vec<u8>,
    signature: Vec<u8>,
}

/// Why the relay refused a push. A refused push stores nothing.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Refusal {
    /// The `409`: the blind ids (base64url) whose base seq is not the relay's current one.
    Stale(Vec<String>),
    /// A body that fails the wire rules, with the rule that failed.
    Malformed(String),
}

/// The in-memory relay of one space.
#[derive(Default)]
pub(super) struct TestRelay {
    /// The signed log entries in order, as they were posted (each `entry`, with its signature).
    entries: Vec<Value>,
    /// The envelopes that came with the log's appends.
    envelopes: Vec<Envelope>,
    /// The signed key bundle the relay serves.
    bundle: Option<Value>,
    /// The latest change for each blind id.
    latest: BTreeMap<Vec<u8>, Stored>,
    /// The highest seq the relay has given.
    highest_seq: i64,
}

impl TestRelay {
    /// `POST /v1/spaces`: the space's first entry and its envelopes, checked with the log's wire rules. A relay
    /// that already holds a space refuses a second one.
    pub(super) fn create_space(&mut self, body: &Value) -> Result<(), String> {
        if !self.entries.is_empty() {
            return Err("the space exists".to_string());
        }
        let request =
            validate_log_append(&from_serde(body)).map_err(|failure| format!("{failure:?}"))?;
        self.entries.push(body["entry"].clone());
        self.envelopes = request.envelopes;
        Ok(())
    }

    /// `PUT /v1/me/keys`: the signed key bundle the relay serves from now on.
    pub(super) fn put_bundle(&mut self, bundle: &Value) {
        self.bundle = Some(bundle.clone());
    }

    /// The membership log the relay serves, in order.
    pub(super) fn log(&self) -> Vec<Value> {
        self.entries.clone()
    }

    /// The key bundle the relay serves.
    pub(super) fn bundle(&self) -> Value {
        self.bundle.clone().unwrap_or(Value::Null)
    }

    /// The envelopes the relay holds for one recipient, one per epoch.
    pub(super) fn envelopes_of(&self, recipient: &str) -> Vec<Envelope> {
        self.envelopes
            .iter()
            .filter(|envelope| envelope.recipient == recipient)
            .cloned()
            .collect()
    }

    /// `POST /v1/spaces/{id}/push`: a batch, all or nothing. Every change's base seq must be the seq the relay
    /// holds for its blind id (0 for none). If any is not, the whole batch is refused as stale and nothing is
    /// stored. Otherwise each change gets the next seq, and the batch's seqs come back in order.
    pub(super) fn push(&mut self, author: &str, body: &Value) -> Result<Vec<i64>, Refusal> {
        let request = validate_push(&from_serde(body))
            .map_err(|failure| Refusal::Malformed(format!("{failure:?}")))?;
        let stale: Vec<String> = request
            .changes
            .iter()
            .filter(|change| self.seq_of(&change.blind_id) != change.base_seq)
            .map(|change| to_base64url(&change.blind_id))
            .collect();
        if !stale.is_empty() {
            return Err(Refusal::Stale(stale));
        }
        let mut seqs = Vec::with_capacity(request.changes.len());
        for change in request.changes {
            self.highest_seq += 1;
            seqs.push(self.highest_seq);
            self.latest.insert(
                change.blind_id,
                Stored {
                    seq: self.highest_seq,
                    author: author.to_string(),
                    epoch: change.epoch,
                    log_head: change.log_head,
                    ciphertext: change.ciphertext,
                    signature: change.signature,
                },
            );
        }
        Ok(seqs)
    }

    /// `POST /v1/spaces/{id}/pull`: the latest change of each blind id after `cursor`, by seq, up to `limit`. The
    /// page's cursor is the seq of its last change, or the cursor asked for when it holds none.
    pub(super) fn pull(&self, cursor: i64, limit: usize) -> Value {
        validate_pull(&from_serde(&json!({ "cursor": cursor, "limit": limit })))
            .expect("the engine asks for a page the wire rules allow");
        let mut after: Vec<(&Vec<u8>, &Stored)> = self
            .latest
            .iter()
            .filter(|(_, stored)| stored.seq > cursor)
            .collect();
        after.sort_by_key(|(_, stored)| stored.seq);
        let more = after.len() > limit;
        let page = &after[..after.len().min(limit)];
        let next = page.last().map_or(cursor, |(_, stored)| stored.seq);
        let changes: Vec<Value> = page
            .iter()
            .map(|(blind, stored)| {
                json!({
                    "seq": stored.seq,
                    "blind_id": to_base64url(blind),
                    "epoch": stored.epoch,
                    "author": stored.author,
                    "log_head": to_base64url(&stored.log_head),
                    "ciphertext": to_base64url(&stored.ciphertext),
                    "signature": to_base64url(&stored.signature),
                })
            })
            .collect();
        json!({ "changes": changes, "cursor": next, "more": more })
    }

    /// How many blind ids the relay holds a change for: its latest version of each.
    pub(super) fn change_count(&self) -> usize {
        self.latest.len()
    }

    fn seq_of(&self, blind_id: &[u8]) -> i64 {
        self.latest.get(blind_id).map_or(0, |stored| stored.seq)
    }
}
