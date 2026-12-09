//! The headless phone's tests (`phone.rs`): phones, each a directory with its own database, over one in-memory relay
//! (`TestRelay`), run in-process through `phone::run`. No test touches the network, and each test removes its own directories.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::NaiveDate;
use rusqlite::Connection;
use serde_json::{Value, json};

use crate::db::recurring_posting_id;
use crate::sync::adapter::phone::{DATABASE, KEYSTORE, Outcome, run};
use crate::sync::adapter::relay::{Failure, LogEnvelope, LogPage, Me, RelayPort, Reply};
use crate::sync::adapter::relay_invites::{CreatedInvite, InviteRelay};
use crate::sync::core::base64url::from_base64url;
use crate::sync::core::bytes::to_hex;
use crate::sync::core::cause::{CauseClaim, CauseMark, check_cause};
use crate::sync::core::jcs::JsonValue;
use crate::sync::core::log_replay::{ReplayOptions, replay_log};
use crate::sync::core::log_rules::Role;
use crate::sync::core::log_state::member_of;
use crate::sync::core::wire_invite::InviteListing;
use crate::sync::core::wire_invite_fields::InviteRole;
use crate::sync::core::wire_join::{JoinRequest, PendingRequest, validate_join_request};
use crate::sync::core::record_plaintext::from_serde;
use crate::sync::engine::test_relay::{Refusal, TestRelay};

/// Who may pull and who may push, as the relay's `ACCESS` table lists them (`apps/relay/src/core/handle.ts`).
const PULL_ROLES: [Role; 4] = [Role::Owner, Role::Admin, Role::Writer, Role::Reader];
const PUSH_ROLES: [Role; 3] = [Role::Owner, Role::Admin, Role::Writer];

mod members;

const ORIGIN: &str = "https://relay.test";
const TOKEN: &str = "relay-token";
/// A sync password that passes the rule: 12 to 1024 code points, and a zxcvbn score of 4.
const PASSWORD: &str = "Proof-lantern-8841-zebra";
const WRONG_PASSWORD: &str = "Wrong-lantern-8841-zebra";
const ACCOUNT: &str = "acct_owner";
/// A memo the relay must never hold as text.
const MEMO: &str = "a memo the relay must not read";

/// The records one phone starts with: an account, a category, a tag and one spending record with a memo and an amount.
const BOOKS: &str = "
INSERT INTO accounts (id, name_en, name_th, kind, bank_code, color, uses_shared_album, enabled)
  VALUES ('bank_test', 'Test Bank', 'ธนาคารทดสอบ', 'bank', '999', '#111111', 1, 1);
INSERT INTO categories (id, name_en, name_th, kind, icon, color, is_system, sort_order, archived)
  VALUES ('cat_test', 'Test cat', 'หมวดทดสอบ', 'spending', 'x', '#222222', 0, 3, 0);
INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_test', 'Trip', '#555555', 0, 0);
INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
    payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
  VALUES ('rec_spend', 'spending', 98765, 'THB', '2026-01-02', '12:30', 'bank_test', 'cat_test', 'Shop', 'shop',
    'a memo the relay must not read', 'manual', 'ok', 1, 1, '2026-01-02T05:30:00.000Z', '2026-01-02T05:30:00.000Z');
";

/// Thirty tags of their own, so one author's few changes stay under the hold rule (a fifth of the records a phone holds).
fn padding() -> String {
    (0..30)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_p{i:02}', 'Pad {i}', '#999999', 0, 0);\n")
        })
        .collect()
}

/// The SQL that reads the test's rows, one line each, in a fixed order, so two phones can be compared (`adapter/tests.rs`).
const SNAPSHOT: &str = "
SELECT 'tag|' || id || '|' || name FROM tags WHERE id = 'tag_test' OR id LIKE 'tag_h%'
UNION ALL SELECT 'account|' || id || '|' || name_en FROM accounts WHERE id = 'bank_test'
UNION ALL SELECT 'category|' || id || '|' || name_en FROM categories WHERE id = 'cat_test'
UNION ALL SELECT 'record|' || id || '|' || COALESCE(note, '') || '|' || CAST(amount_satang AS TEXT)
  FROM records WHERE id LIKE 'rec_%'
ORDER BY 1";

/// A folder under the system's temporary directory, with one folder per phone. It is removed when the test ends, as
/// `copy.rs`'s tests name theirs.
struct Root(PathBuf);

impl Root {
    fn new() -> Self {
        Root(std::env::temp_dir().join(format!("openjot-phone-{}", uuid::Uuid::new_v4().simple())))
    }

    fn phone(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Root {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// One space on the shared relay: its `TestRelay` storage and its open invites (ADR 0010, decision 4).
#[derive(Default)]
struct SpaceState {
    relay: TestRelay,
    invites: std::collections::BTreeMap<String, StoredInvite>,
}

/// One invite the relay registered, with the join request sent for it when one waits.
struct StoredInvite {
    invite_id: String,
    role: String,
    expires_at: i64,
    created_by: String,
    request: Option<JoinRequest>,
    received_at: i64,
}

/// Everything the shared relay holds: which account each token reaches (a test registers its phones' tokens before
/// their first command; an unregistered token reaches `ACCOUNT`, as the first phones did), each account's key
/// bundle, and each space by id in creation order.
#[derive(Default)]
struct NetInner {
    accounts: std::collections::BTreeMap<String, String>,
    bundles: std::collections::BTreeMap<String, Value>,
    spaces: std::collections::BTreeMap<String, SpaceState>,
    order: Vec<String>,
    /// Every space a push reached, in order (the push order a run made).
    push_log: Vec<String>,
    /// Every space a pull reached, in order (which passes a run pulled).
    pull_log: Vec<String>,
    /// Every space whose log was read, in order (which pending joins a run scanned).
    read_log_spaces: Vec<String>,
    /// Spaces whose log read never ends: each page advances one entry and says `more`.
    endless_logs: std::collections::BTreeSet<String>,
    /// Spaces whose log read answers `403`, as a relay that refuses this device would.
    unreadable: std::collections::BTreeSet<String>,
    /// Spaces whose log read cannot reach the relay, as an offline phone's would.
    log_down: std::collections::BTreeSet<String>,
    /// Spaces whose invite listing fails.
    fail_list_invites: std::collections::BTreeSet<String>,
    /// Spaces whose pull answers with the given failure, as a relay refusing this member would.
    fail_pull: std::collections::BTreeMap<String, Failure>,
    /// Whether clearing a join request fails.
    fail_delete_join: bool,
    /// A space's next appends that answer `not-head` regardless, for the count left.
    not_head_forced: std::collections::BTreeMap<String, usize>,
    /// A space's next appends that store the entry and then answer unreachable, for the count left:
    /// the lost reply, where the entry may have landed.
    lost_append_replies: std::collections::BTreeMap<String, usize>,
    /// A space's next appends that answer unreachable without storing anything, for the count left.
    unreachable_appends: std::collections::BTreeMap<String, usize>,
}

impl NetInner {
    /// The replayed log state of a space, for the membership and role checks the relay routes make.
    fn log_state(&self, space: &str) -> Option<crate::sync::core::log_state::LogState> {
        let state = self.spaces.get(space)?;
        let entries: Vec<JsonValue> = state.relay.log().iter().map(from_serde).collect();
        replay_log(
            &entries,
            &ReplayOptions {
                space_id: space.to_string(),
                remembered: None,
            },
        )
        .ok()
    }

    /// This account's role in a space, or `None` when it is not a member (or the space is not there).
    fn role_of(&self, space: &str, account: &str) -> Option<Role> {
        self.log_state(space)
            .and_then(|state| member_of(&state, account).map(|member| member.role))
    }

    /// Whether the account was ever a member: the genesis author, or named by an `add` (the relay's
    /// `ever` access for a log read; a stranger learns nothing, a former member may still read the log).
    fn ever_member(&self, space: &str, account: &str) -> bool {
        let Some(state) = self.spaces.get(space) else {
            return false;
        };
        let entries = state.relay.log();
        entries
            .first()
            .is_some_and(|entry| entry["author"].as_str() == Some(account))
            || entries.iter().any(|entry| {
                entry["kind"] == "add" && entry["body"]["account_id"].as_str() == Some(account)
            })
    }

    /// The head each prefix of a space's log leaves, by head hex: the map a cause claim's head numbers
    /// are read from (the relay's `headN`).
    fn heads_of(&self, space: &str) -> std::collections::BTreeMap<String, i64> {
        let mut heads = std::collections::BTreeMap::new();
        let Some(state) = self.spaces.get(space) else {
            return heads;
        };
        let entries: Vec<JsonValue> = state.relay.log().iter().map(from_serde).collect();
        for end in 1..=entries.len() {
            if let Ok(replayed) = replay_log(
                &entries[..end],
                &ReplayOptions {
                    space_id: space.to_string(),
                    remembered: None,
                },
            ) {
                heads.insert(replayed.head, replayed.n);
            }
        }
        heads
    }

    fn generation_of(&self, space: &str) -> Option<String> {
        let generation = self.spaces.get(space)?.relay.generation();
        (!generation.is_empty()).then_some(generation)
    }
}

/// The shared in-memory relay, the calls the phones made to it in order, and the origin and token each phone reached it with.
#[derive(Clone)]
struct Net {
    inner: Arc<Mutex<NetInner>>,
    calls: Arc<Mutex<Vec<&'static str>>>,
    reached: Arc<Mutex<Vec<(String, Option<String>)>>>,
}

impl Net {
    fn new() -> Self {
        Net::with_accounts(&[])
    }

    /// A relay whose phones reach the account named for each token (each test account its own token).
    fn with_accounts(accounts: &[(&str, &str)]) -> Self {
        Net {
            inner: Arc::new(Mutex::new(NetInner {
                accounts: accounts
                    .iter()
                    .map(|(token, account)| (token.to_string(), account.to_string()))
                    .collect(),
                ..NetInner::default()
            })),
            calls: Arc::new(Mutex::new(Vec::new())),
            reached: Arc::new(Mutex::new(Vec::new())),
        }
    }

    /// Runs one command on the phone in `dir`. Every phone reaches the one shared relay, as the account its token
    /// names (an unregistered token, the account the first phones used).
    fn command(&self, dir: &Path, command: &str, stdin: &str) -> Outcome {
        run(dir, command, stdin, |origin: &str, token: Option<&str>| {
            self.reached
                .lock()
                .unwrap()
                .push((origin.to_string(), token.map(str::to_string)));
            let account = self
                .inner
                .lock()
                .unwrap()
                .accounts
                .get(token.unwrap_or_default())
                .cloned()
                .unwrap_or_else(|| ACCOUNT.to_string());
            Ok(Port {
                inner: Arc::clone(&self.inner),
                calls: Arc::clone(&self.calls),
                account,
            })
        })
    }

    /// How many calls reached the relay.
    fn calls(&self) -> usize {
        self.calls.lock().unwrap().len()
    }

    /// Every space a push reached, in order.
    fn pushes(&self) -> Vec<String> {
        self.inner.lock().unwrap().push_log.clone()
    }

    /// Forgets the pushes so far, so one run's push order can be read alone.
    fn clear_pushes(&self) {
        self.inner.lock().unwrap().push_log.clear();
    }

    /// Every space a pull reached, in order.
    fn pulls(&self) -> Vec<String> {
        self.inner.lock().unwrap().pull_log.clone()
    }

    /// Forgets the pulls so far, so one run's pulls can be read alone.
    fn clear_pulls(&self) {
        self.inner.lock().unwrap().pull_log.clear();
    }

    /// Makes one space's log read endless (or finite again).
    fn set_endless_log(&self, space: &str, endless: bool) {
        let mut inner = self.inner.lock().unwrap();
        if endless {
            inner.endless_logs.insert(space.to_string());
        } else {
            inner.endless_logs.remove(space);
        }
    }

    /// Every space whose log was read, in order.
    fn read_logs(&self) -> Vec<String> {
        self.inner.lock().unwrap().read_log_spaces.clone()
    }

    /// The log reads for the given spaces, in order. A run now also reads each shared space's whole
    /// log in its pass (the log step), so a pending-join scan assertion filters to the pending ids.
    fn read_logs_for(&self, space_ids: &[String]) -> Vec<String> {
        self.read_logs()
            .into_iter()
            .filter(|space| space_ids.contains(space))
            .collect()
    }

    /// Forgets the log reads so far, so one run's scans can be read alone.
    fn clear_read_logs(&self) {
        self.inner.lock().unwrap().read_log_spaces.clear();
    }

    /// Makes one space's invite listing fail (or succeed again).
    fn set_list_invites_fails(&self, space: &str, fails: bool) {
        let mut inner = self.inner.lock().unwrap();
        if fails {
            inner.fail_list_invites.insert(space.to_string());
        } else {
            inner.fail_list_invites.remove(space);
        }
    }

    /// Makes clearing a join request fail (or succeed again).
    fn set_delete_join_fails(&self, fails: bool) {
        self.inner.lock().unwrap().fail_delete_join = fails;
    }

    /// Replaces a waiting request's MAC with junk, so its verdict is `cleared`.
    fn tamper_request(&self, space: &str, invite_id: &str) {
        let mut inner = self.inner.lock().unwrap();
        let request = inner.spaces.get_mut(space).unwrap().invites.get_mut(invite_id).unwrap().request.as_mut().expect("a waiting request");
        request.mac = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".to_string();
    }

    /// Makes one space's pull answer with `failure` (or answer normally again with `None`).
    fn set_pull_failure(&self, space: &str, failure: Option<Failure>) {
        let mut inner = self.inner.lock().unwrap();
        match failure {
            Some(failure) => {
                inner.fail_pull.insert(space.to_string(), failure);
            }
            None => {
                inner.fail_pull.remove(space);
            }
        }
    }

    /// Makes one space's log read answer `403` (or readable again).
    fn set_unreadable(&self, space: &str, unreadable: bool) {
        let mut inner = self.inner.lock().unwrap();
        if unreadable {
            inner.unreadable.insert(space.to_string());
        } else {
            inner.unreadable.remove(space);
        }
    }

    /// Forces the next `times` appends to one space to answer `not-head`, ahead of the log's own check.
    #[allow(dead_code, reason = "E2c-2's journeys force a not-head")]
    fn set_not_head(&self, space: &str, times: usize) {
        self.inner
            .lock()
            .unwrap()
            .not_head_forced
            .insert(space.to_string(), times);
    }

    /// Forces the next `times` appends to one space to store their entry and then answer
    /// `Unreachable`, as a reply lost after the log took the entry would.
    fn set_lost_append_reply(&self, space: &str, times: usize) {
        self.inner
            .lock()
            .unwrap()
            .lost_append_replies
            .insert(space.to_string(), times);
    }

    /// Forces the next `times` appends to one space to answer `Unreachable` storing nothing, as a
    /// reply lost before the log took the entry would.
    fn set_unreachable_append(&self, space: &str, times: usize) {
        self.inner
            .lock()
            .unwrap()
            .unreachable_appends
            .insert(space.to_string(), times);
    }

    /// Makes one space's log read fail as unreachable (or reachable again).
    fn set_log_down(&self, space: &str, down: bool) {
        let mut inner = self.inner.lock().unwrap();
        if down {
            inner.log_down.insert(space.to_string());
        } else {
            inner.log_down.remove(space);
        }
    }

    /// Every byte the relay stores, across its spaces.
    fn stored_bytes(&self) -> Vec<u8> {
        let inner = self.inner.lock().unwrap();
        let mut out = Vec::new();
        for state in inner.spaces.values() {
            out.extend_from_slice(&state.relay.stored_bytes());
        }
        out
    }
}

/// One phone's port onto the shared relay, as one account: the space calls over the space's `TestRelay` and the
/// invite routes over its invites (ADR 0010, decision 4), with the relay's own membership answers — a non-member
/// gets `space-missing` everywhere but the join route, an invite is used once, and an `add` drops the account's
/// invites.
struct Port {
    inner: Arc<Mutex<NetInner>>,
    calls: Arc<Mutex<Vec<&'static str>>>,
    account: String,
}

impl Port {
    fn note(&self, call: &'static str) {
        self.calls.lock().unwrap().push(call);
    }

    /// The caller must be a current member of the space (the relay's `any` access for a pull or an
    /// append): a former member is unauthorized, a stranger learns nothing (`space-missing`).
    fn require_current(inner: &NetInner, space: &str, account: &str) -> Result<Role, Failure> {
        match inner.role_of(space, account) {
            Some(role) => Ok(role),
            None if inner.ever_member(space, account) => Err(Failure::Unauthorized),
            None => Err(Failure::SpaceMissing),
        }
    }

    /// The caller must hold one of `roles`, the relay's `ACCESS` list for a pull or a push: a member with
    /// another role or a former member is unauthorized, and a stranger learns nothing (`space-missing`).
    fn require_role(
        inner: &NetInner,
        space: &str,
        account: &str,
        roles: &[Role],
    ) -> Result<(), Failure> {
        match inner.role_of(space, account) {
            Some(role) if roles.contains(&role) => Ok(()),
            Some(_) => Err(Failure::Unauthorized),
            None if inner.ever_member(space, account) => Err(Failure::Unauthorized),
            None => Err(Failure::SpaceMissing),
        }
    }

    /// The caller must administer the space: owner or admin, the invite routes' rule.
    fn require_admin(inner: &NetInner, space: &str, account: &str) -> Result<Role, Failure> {
        match inner.role_of(space, account) {
            None => Err(Failure::SpaceMissing),
            Some(role @ (Role::Owner | Role::Admin)) => Ok(role),
            Some(_) => Err(Failure::Refused("not-allowed")),
        }
    }
}

fn generation(inner: &NetInner, space: &str) -> Option<String> {
    inner.generation_of(space)
}

impl RelayPort for Port {
    async fn me(&self) -> Result<Reply<Me>, Failure> {
        self.note("me");
        let inner = self.inner.lock().unwrap();
        let keys = inner.bundles.get(&self.account).cloned();
        let spaces = inner
            .order
            .iter()
            .filter(|id| inner.role_of(id, &self.account).is_some())
            .cloned()
            .collect();
        Ok(Reply {
            body: Me {
                account_id: self.account.clone(),
                keys,
                keys_held: false,
                spaces,
            },
            generation: None,
        })
    }

    async fn put_keys(&self, bundle: &Value) -> Result<Reply<()>, Failure> {
        self.note("put_keys");
        self.inner
            .lock()
            .unwrap()
            .bundles
            .insert(self.account.clone(), bundle.clone());
        Ok(Reply {
            body: (),
            generation: None,
        })
    }

    async fn create_space(&self, body: &Value) -> Result<Reply<()>, Failure> {
        self.note("create_space");
        let space_id = body["entry"]["space_id"]
            .as_str()
            .ok_or(Failure::Refused("relay-refused"))?
            .to_string();
        let mut inner = self.inner.lock().unwrap();
        if inner.spaces.contains_key(&space_id) {
            return Err(Failure::Refused("relay-refused"));
        }
        let mut relay = TestRelay::default();
        relay
            .create_space(body)
            .map_err(|_| Failure::Refused("relay-refused"))?;
        inner.order.push(space_id.clone());
        let generation = {
            let first = relay.generation();
            (!first.is_empty()).then_some(first)
        };
        inner.spaces.insert(
            space_id,
            SpaceState {
                relay,
                invites: Default::default(),
            },
        );
        Ok(Reply {
            body: (),
            generation,
        })
    }

    async fn read_log(&self, space: &str, after: Option<i64>) -> Result<Reply<LogPage>, Failure> {
        self.note("read_log");
        let mut inner = self.inner.lock().unwrap();
        inner.read_log_spaces.push(space.to_string());
        if inner.endless_logs.contains(space) {
            return Ok(Reply {
                body: LogPage {
                    entries: vec![from_serde(&json!({"n": after.unwrap_or(0) + 1}))],
                    envelopes: Vec::new(),
                    more: true,
                    notice: None,
                },
                generation: None,
            });
        }
        if inner.unreadable.contains(space) {
            return Err(Failure::Unauthorized);
        }
        if inner.log_down.contains(space) {
            return Err(Failure::Unreachable);
        }
        let state = inner.spaces.get(space).ok_or(Failure::SpaceMissing)?;
        // A log read admits ever-members (a former member may still read it); a stranger gets space-missing.
        if !inner.ever_member(space, &self.account) {
            return Err(Failure::SpaceMissing);
        }
        let entries: Vec<JsonValue> = state
            .relay
            .log()
            .iter()
            .map(from_serde)
            .filter(|entry| {
                let n = match entry.get("n") {
                    Some(JsonValue::Int(n)) => *n,
                    _ => 0,
                };
                after.is_none_or(|from| n > from)
            })
            .collect();
        let envelopes = state
            .relay
            .all_envelopes()
            .into_iter()
            .map(|envelope| LogEnvelope {
                recipient: envelope.recipient,
                epoch: envelope.epoch,
                sealed: envelope.sealed,
            })
            .collect();
        Ok(Reply {
            body: LogPage {
                entries,
                envelopes,
                more: false,
                notice: None,
            },
            generation: generation(&inner, space),
        })
    }

    async fn append_log(&self, space: &str, body: &Value) -> Result<Reply<()>, Failure> {
        self.note("append_log");
        let mut inner = self.inner.lock().unwrap();
        Self::require_current(&inner, space, &self.account)?;
        let forced = {
            let left = inner.not_head_forced.entry(space.to_string()).or_insert(0);
            if *left > 0 {
                *left -= 1;
                true
            } else {
                false
            }
        };
        if forced {
            return Err(Failure::Refused("not-head"));
        }
        let unreachable = {
            let left = inner.unreachable_appends.entry(space.to_string()).or_insert(0);
            if *left > 0 {
                *left -= 1;
                true
            } else {
                false
            }
        };
        if unreachable {
            return Err(Failure::Unreachable);
        }
        let lost_reply = {
            let left = inner.lost_append_replies.entry(space.to_string()).or_insert(0);
            if *left > 0 {
                *left -= 1;
                true
            } else {
                false
            }
        };
        let head_n = inner.log_state(space).map(|state| state.n + 1);
        if let (Some(want), Some(got)) = (head_n, body["entry"]["n"].as_i64())
            && got != want
        {
            return Err(Failure::Refused("not-head"));
        }
        let generation = generation(&inner, space);
        let state = inner.spaces.get_mut(space).ok_or(Failure::SpaceMissing)?;
        state
            .relay
            .append_log(body)
            .map_err(|_| Failure::Refused("relay-refused"))?;
        // An invite is used once: an `add` drops every invite whose request names the added account.
        let entry = &body["entry"];
        if entry["kind"] == "add"
            && let Some(added) = entry["body"]["account_id"].as_str()
        {
            state.invites.retain(|_, invite| {
                invite
                    .request
                    .as_ref()
                    .is_none_or(|request| request.account_id != added)
            });
        }
        if lost_reply {
            return Err(Failure::Unreachable);
        }
        Ok(Reply {
            body: (),
            generation,
        })
    }

    async fn pull(
        &self,
        space: &str,
        cursor: i64,
        limit: usize,
    ) -> Result<Reply<JsonValue>, Failure> {
        self.note("pull");
        let mut inner = self.inner.lock().unwrap();
        inner.pull_log.push(space.to_string());
        if let Some(failure) = inner.fail_pull.get(space) {
            return Err(failure.clone());
        }
        let state = inner.spaces.get(space).ok_or(Failure::SpaceMissing)?;
        // A pull admits an owner, admin, writer or reader; anyone else is unauthorized or a stranger.
        Self::require_role(&inner, space, &self.account, &PULL_ROLES)?;
        let page = state.relay.pull(cursor, limit);
        Ok(Reply {
            body: from_serde(&page),
            generation: generation(&inner, space),
        })
    }

    async fn push(&self, space: &str, body: &Value) -> Result<Reply<Vec<i64>>, Failure> {
        self.note("push");
        let mut inner = self.inner.lock().unwrap();
        inner.push_log.push(space.to_string());
        if !inner.spaces.contains_key(space) {
            return Err(Failure::SpaceMissing);
        }
        // Only an owner, admin or writer may push; anyone else is unauthorized or a stranger.
        Self::require_role(&inner, space, &self.account, &PUSH_ROLES)?;
        // In the real relay's order (`push.ts`): every change's epoch, then the stale check, then the causes.
        let changes = body["changes"].as_array().cloned().unwrap_or_default();
        let head_epoch = inner.log_state(space).map(|state| state.epoch);
        if let Some(index) = changes
            .iter()
            .position(|change| change["epoch"].as_i64() != head_epoch)
        {
            return Err(Failure::Rejected {
                problem: "wrong-epoch",
                index: Some(index),
            });
        }
        let stale = inner.spaces[space].relay.stale_ids(body);
        if !stale.is_empty() {
            return Err(Failure::Stale(stale));
        }
        // The log is replayed only when a change claims a cause, as the real relay loads its entries.
        if changes
            .iter()
            .any(|change| change.get("cause").is_some_and(|cause| !cause.is_null()))
        {
            let heads = inner.heads_of(space);
            let entries: Vec<JsonValue> = inner.spaces[space]
                .relay
                .log()
                .iter()
                .map(from_serde)
                .collect();
            for (index, change) in changes.iter().enumerate() {
                let rejected = |problem: &'static str| Failure::Rejected {
                    problem,
                    index: Some(index),
                };
                let Some(cause) = change.get("cause").filter(|cause| !cause.is_null()) else {
                    continue;
                };
                let mark = match cause {
                    Value::String(text) if text == "restore" => CauseMark::Restore,
                    Value::Number(number) => number
                        .as_f64()
                        .map_or(CauseMark::Other, CauseMark::Entry),
                    _ => CauseMark::Other,
                };
                let blind = from_base64url(change["blind_id"].as_str().unwrap_or_default())
                    .unwrap_or_default();
                let new_head_n = from_base64url(change["log_head"].as_str().unwrap_or_default())
                    .and_then(|head| heads.get(&to_hex(&head)).copied());
                let previous = inner.spaces[space].relay.current(&blind);
                let claim = match (new_head_n, previous) {
                    (Some(new_head_n), Some((author, head))) => heads
                        .get(&to_hex(&head))
                        .map(|previous_head_n| CauseClaim {
                            cause: mark,
                            pusher: self.account.clone(),
                            previous_author: author,
                            previous_head_n: Some(*previous_head_n as f64),
                            new_head_n: Some(new_head_n as f64),
                        }),
                    (Some(new_head_n), None) if mark == CauseMark::Restore => {
                        Some(CauseClaim {
                            cause: mark,
                            pusher: self.account.clone(),
                            previous_author: self.account.clone(),
                            previous_head_n: Some(0.0),
                            new_head_n: Some(new_head_n as f64),
                        })
                    }
                    _ => None,
                };
                let passes = claim.is_some_and(|claim| check_cause(&claim, &entries));
                if !passes {
                    return Err(rejected("cause-refused"));
                }
            }
        }
        let generation = generation(&inner, space);
        let state = inner.spaces.get_mut(space).ok_or(Failure::SpaceMissing)?;
        match state.relay.push(&self.account.clone(), body) {
            Ok(seqs) => Ok(Reply {
                body: seqs,
                generation,
            }),
            Err(Refusal::Stale(ids)) => Err(Failure::Stale(ids)),
            Err(Refusal::Malformed(_)) => Err(Failure::Refused("relay-refused")),
        }
    }
}

impl InviteRelay for Port {
    async fn create_invite(
        &self,
        space: &str,
        body: &Value,
    ) -> Result<Reply<CreatedInvite>, Failure> {
        self.note("create_invite");
        let invite_id = body["invite_id"]
            .as_str()
            .ok_or(Failure::Refused("relay-refused"))?
            .to_string();
        let role = body["role"]
            .as_str()
            .ok_or(Failure::Refused("relay-refused"))?
            .to_string();
        let expires_at = body["expires_at"]
            .as_i64()
            .ok_or(Failure::Refused("relay-refused"))?;
        let mut inner = self.inner.lock().unwrap();
        let caller = Self::require_admin(&inner, space, &self.account)?;
        if role == "admin" && caller != Role::Owner {
            return Err(Failure::Refused("not-allowed"));
        }
        let now = crate::sync::adapter::now_ms() as i64;
        if expires_at <= now {
            return Err(Failure::Refused("relay-refused"));
        }
        let kept = expires_at.min(now + 7 * 24 * 60 * 60 * 1000);
        let generation = generation(&inner, space);
        let state = inner.spaces.get_mut(space).ok_or(Failure::SpaceMissing)?;
        if state.invites.contains_key(&invite_id) {
            return Err(Failure::Refused("invite-exists"));
        }
        let open = state
            .invites
            .values()
            .filter(|invite| invite.expires_at > now)
            .count();
        if open >= 20 {
            return Err(Failure::Refused("too-many-invites"));
        }
        state.invites.insert(
            invite_id.clone(),
            StoredInvite {
                invite_id: invite_id.clone(),
                role,
                expires_at: kept,
                created_by: self.account.clone(),
                request: None,
                received_at: 0,
            },
        );
        Ok(Reply {
            body: CreatedInvite {
                invite_id,
                expires_at: kept,
            },
            generation,
        })
    }

    async fn list_invites(&self, space: &str) -> Result<Reply<Vec<InviteListing>>, Failure> {
        self.note("list_invites");
        let inner = self.inner.lock().unwrap();
        if inner.fail_list_invites.contains(space) {
            return Err(Failure::Refused("relay-refused"));
        }
        Self::require_admin(&inner, space, &self.account)?;
        let now = crate::sync::adapter::now_ms() as i64;
        let state = inner.spaces.get(space).ok_or(Failure::SpaceMissing)?;
        let listing = state
            .invites
            .values()
            .filter(|invite| invite.expires_at > now)
            .map(|invite| InviteListing {
                invite_id: invite.invite_id.clone(),
                role: InviteRole::parse(&invite.role).unwrap_or(InviteRole::Reader),
                expires_at: invite.expires_at,
                created_by: invite.created_by.clone(),
                request: invite.request.as_ref().map(|request| PendingRequest {
                    request: request.clone(),
                    received_at: invite.received_at,
                }),
            })
            .collect();
        Ok(Reply {
            body: listing,
            generation: generation(&inner, space),
        })
    }

    async fn delete_invite(
        &self,
        space: &str,
        invite_id: &str,
    ) -> Result<Reply<()>, Failure> {
        self.note("delete_invite");
        let mut inner = self.inner.lock().unwrap();
        Self::require_admin(&inner, space, &self.account)?;
        let generation = generation(&inner, space);
        let state = inner.spaces.get_mut(space).ok_or(Failure::SpaceMissing)?;
        if state.invites.remove(invite_id).is_none() {
            return Err(Failure::Refused("invite-missing"));
        }
        Ok(Reply {
            body: (),
            generation,
        })
    }

    async fn post_join(
        &self,
        space: &str,
        invite_id: &str,
        body: &Value,
    ) -> Result<Reply<()>, Failure> {
        self.note("post_join");
        let request = validate_join_request(Some(&from_serde(body)))
            .map_err(|_| Failure::Refused("relay-refused"))?;
        if request.account_id != self.account {
            return Err(Failure::Refused("account-not-caller"));
        }
        let mut inner = self.inner.lock().unwrap();
        if inner.role_of(space, &self.account).is_some() {
            return Err(Failure::Refused("already-member"));
        }
        let now = crate::sync::adapter::now_ms() as i64;
        let generation = generation(&inner, space);
        let state = inner
            .spaces
            .get_mut(space)
            .ok_or(Failure::Refused("invite-missing"))?;
        let invite = state
            .invites
            .get_mut(invite_id)
            .ok_or(Failure::Refused("invite-missing"))?;
        if invite.expires_at <= now {
            return Err(Failure::Refused("invite-missing"));
        }
        if let Some(existing) = &invite.request {
            // The same caller sending the same body again answers as the first did; any other second request is used.
            if *existing == request {
                return Ok(Reply {
                    body: (),
                    generation,
                });
            }
            return Err(Failure::Refused("invite-used"));
        }
        invite.request = Some(request);
        invite.received_at = now.max(1);
        Ok(Reply {
            body: (),
            generation,
        })
    }

    async fn get_join(
        &self,
        space: &str,
        invite_id: &str,
    ) -> Result<Reply<()>, Failure> {
        self.note("get_join");
        let inner = self.inner.lock().unwrap();
        let generation = generation(&inner, space);
        let state = inner.spaces.get(space).ok_or(Failure::Refused("invite-missing"))?;
        let invite = state
            .invites
            .get(invite_id)
            .ok_or(Failure::Refused("invite-missing"))?;
        match &invite.request {
            Some(request) if request.account_id == self.account => Ok(Reply {
                body: (),
                generation,
            }),
            _ => Err(Failure::Refused("invite-missing")),
        }
    }

    async fn delete_join(
        &self,
        space: &str,
        invite_id: &str,
    ) -> Result<Reply<()>, Failure> {
        self.note("delete_join");
        let mut inner = self.inner.lock().unwrap();
        if inner.fail_delete_join {
            return Err(Failure::Refused("relay-refused"));
        }
        Self::require_admin(&inner, space, &self.account)?;
        let generation = generation(&inner, space);
        let state = inner.spaces.get_mut(space).ok_or(Failure::SpaceMissing)?;
        let invite = state
            .invites
            .get_mut(invite_id)
            .ok_or(Failure::Refused("invite-missing"))?;
        invite.request = None;
        invite.received_at = 0;
        Ok(Reply {
            body: (),
            generation,
        })
    }
}

/// The stdin of a command: one JSON object.
fn input(value: Value) -> String {
    value.to_string()
}

/// The reply a command wrote, read as JSON. A reply is exactly one line.
fn reply(outcome: &Outcome) -> Value {
    assert_eq!(
        outcome.stdout.matches('\n').count(),
        1,
        "a reply is one line"
    );
    serde_json::from_str(outcome.stdout.trim_end()).expect("a JSON reply")
}

/// The device id a phone's `device-id` names, which is a 16-digit hex text while the phone has one.
fn device_of(net: &Net, dir: &Path) -> String {
    let outcome = net.command(dir, "device-id", "");
    assert_eq!(outcome.exit, 0, "{}", outcome.stderr);
    reply(&outcome)["deviceId"]
        .as_str()
        .expect("a device id")
        .to_string()
}

/// The first column of each row `sql` gives, as text, read from the phone's database file once its command has closed it.
fn read(dir: &Path, sql: &str) -> Vec<String> {
    let conn = Connection::open(dir.join(DATABASE)).unwrap();
    let mut statement = conn.prepare(sql).unwrap();
    statement
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn snapshot(dir: &Path) -> Vec<String> {
    read(dir, SNAPSHOT)
}

fn contains(haystack: &[u8], needle: &str) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle.as_bytes())
}

/// Nothing a command writes to stderr is a secret. Stdout names the recovery key only in `turn-on`'s reply.
fn assert_no_secret_on_stderr(outcome: &Outcome, secrets: &[&str]) {
    for secret in secrets {
        assert!(!outcome.stderr.contains(*secret), "stderr names a secret");
    }
}

/// Phone A's start: Sync turned on with the password, the books and their padding written, and one run. Gives the recovery key
/// that the turn-on returned.
fn turn_on_with_books(net: &Net, dir: &Path) -> String {
    let turned_on = net.command(
        dir,
        "turn-on",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(turned_on.exit, 0, "{}", turned_on.stderr);
    let recovery = reply(&turned_on)["recoveryKey"]
        .as_str()
        .expect("a recovery key")
        .to_string();
    let books = net.command(
        dir,
        "sql",
        &input(json!({"sql": format!("{BOOKS}{}", padding())})),
    );
    assert_eq!(books.exit, 0, "{}", books.stderr);
    assert_eq!(net.command(dir, "sync", "").exit, 0);
    recovery
}

/// A phone that joins the account with the password, and runs once.
fn join_by_password(net: &Net, dir: &Path) {
    let joined = net.command(
        dir,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_eq!(net.command(dir, "sync", "").exit, 0);
}

#[test]
fn two_phones_share_their_records_through_one_relay() {
    let root = Root::new();
    let net = Net::new();
    let (a, b) = (root.phone("a"), root.phone("b"));

    let turned_on = net.command(
        &a,
        "turn-on",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(turned_on.exit, 0, "{}", turned_on.stderr);
    let recovery = reply(&turned_on)["recoveryKey"]
        .as_str()
        .expect("a recovery key")
        .to_string();
    assert!(a.join(KEYSTORE).is_file(), "turn-on writes the keystore");
    assert!(
        !a.join("keystore.tmp").exists(),
        "the keystore's temporary file is renamed away"
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(a.join(KEYSTORE)).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600, "the keystore is private to the owner");
    }
    assert_no_secret_on_stderr(&turned_on, &[PASSWORD, TOKEN, &recovery]);
    let a_device = device_of(&net, &a);
    assert_eq!(a_device.len(), 16, "a device id is 16 hex digits");

    let books = net.command(
        &a,
        "sql",
        &input(json!({"sql": format!("{BOOKS}{}", padding())})),
    );
    assert_eq!(books.exit, 0, "{}", books.stderr);
    let synced = net.command(&a, "sync", "");
    assert_eq!(synced.exit, 0, "{}", synced.stderr);
    assert_eq!(reply(&synced)["status"]["state"], "idle");

    // B joins with the password. Its first run takes A's books as they are.
    let joined = net.command(
        &b,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_eq!(reply(&joined), json!({"ok": true}));
    assert!(b.join(KEYSTORE).is_file(), "add-phone writes the keystore");
    assert_no_secret_on_stderr(&joined, &[PASSWORD, TOKEN, &recovery]);
    let b_synced = net.command(&b, "sync", "");
    assert_eq!(b_synced.exit, 0, "{}", b_synced.stderr);
    assert_eq!(snapshot(&b), snapshot(&a), "B's rows are A's");
    assert!(
        snapshot(&b).contains(&format!("record|rec_spend|{MEMO}|98765")),
        "the spending record came over"
    );

    // B edits the memo. B's run sends the edit, and A's run brings it back.
    let edit = net.command(
        &b,
        "sql",
        &input(json!({"sql": "UPDATE records SET note = 'lunch on B' WHERE id = 'rec_spend'"})),
    );
    assert_eq!(edit.exit, 0, "{}", edit.stderr);
    assert_eq!(net.command(&b, "sync", "").exit, 0);
    assert_eq!(net.command(&a, "sync", "").exit, 0);
    assert_eq!(
        read(&a, "SELECT note FROM records WHERE id = 'rec_spend'"),
        vec!["lunch on B".to_string()]
    );
    assert_eq!(snapshot(&a), snapshot(&b));

    // The relay holds the memo only as ciphertext, and every phone reached it at the origin and with the token it was given.
    let stored = net.stored_bytes();
    assert!(!contains(&stored, MEMO), "the relay holds the memo as text");
    let reached = net.reached.lock().unwrap().clone();
    assert!(
        reached
            .iter()
            .all(|(origin, token)| origin == ORIGIN && token.as_deref() == Some(TOKEN)),
        "a phone reached the relay at another origin or with another token"
    );
}

#[test]
fn a_phone_added_with_the_recovery_key_joins_and_syncs() {
    let root = Root::new();
    let net = Net::new();
    let (a, c) = (root.phone("a"), root.phone("c"));
    let recovery = turn_on_with_books(&net, &a);

    let joined = net.command(
        &c,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "recoveryKey": recovery})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_eq!(reply(&joined), json!({"ok": true}));
    assert_eq!(net.command(&c, "sync", "").exit, 0);
    assert_eq!(snapshot(&c), snapshot(&a), "C has A's rows");
    assert_no_secret_on_stderr(&joined, &[PASSWORD, TOKEN, recovery.as_str()]);
}

#[test]
fn a_wrong_password_joins_nothing_and_writes_no_keystore() {
    let root = Root::new();
    let net = Net::new();
    let (a, c) = (root.phone("a"), root.phone("c"));
    turn_on_with_books(&net, &a);

    let refused = net.command(
        &c,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": WRONG_PASSWORD})),
    );
    assert_eq!(refused.exit, 1, "{}", refused.stderr);
    assert_eq!(
        reply(&refused),
        json!({"ok": false, "error": "password-wrong"})
    );
    assert!(!c.join(KEYSTORE).exists(), "no keystore is written");
    assert_eq!(
        reply(&net.command(&c, "status", ""))["status"]["state"],
        "off"
    );
    assert_no_secret_on_stderr(&refused, &[WRONG_PASSWORD, TOKEN]);
}

#[test]
fn a_weak_password_and_a_bad_relay_url_are_refused_before_the_relay() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");

    let weak = net.command(
        &a,
        "turn-on",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": "passwordpassword"})),
    );
    assert_eq!(weak.exit, 1, "{}", weak.stderr);
    assert_eq!(reply(&weak), json!({"ok": false, "error": "password-weak"}));
    assert_no_secret_on_stderr(&weak, &["passwordpassword", TOKEN]);

    let bad_url = net.command(
        &a,
        "turn-on",
        &input(
            json!({"relayUrl": "http://relay.example.com", "token": TOKEN, "password": PASSWORD}),
        ),
    );
    assert_eq!(bad_url.exit, 1, "{}", bad_url.stderr);
    assert_eq!(
        reply(&bad_url),
        json!({"ok": false, "error": "bad-relay-url"})
    );

    assert_eq!(net.calls(), 0, "no call reached the relay");
    assert!(!a.join(KEYSTORE).exists(), "no keystore is written");
}

#[test]
fn a_copy_of_a_phone_needs_setup_and_joins_again_with_a_device_id_of_its_own() {
    let root = Root::new();
    let net = Net::new();
    let (a, b, c) = (root.phone("a"), root.phone("b"), root.phone("c"));
    turn_on_with_books(&net, &a);
    join_by_password(&net, &b);

    // C is a copy of A's database with no keystore: the file, and its write-ahead log when there is one.
    fs::create_dir_all(&c).unwrap();
    fs::copy(a.join(DATABASE), c.join(DATABASE)).unwrap();
    let wal = format!("{DATABASE}-wal");
    if a.join(&wal).exists() {
        fs::copy(a.join(&wal), c.join(&wal)).unwrap();
    }
    let a_device = device_of(&net, &a);

    let restored = net.command(&c, "status", "");
    assert_eq!(restored.exit, 0, "{}", restored.stderr);
    assert_eq!(reply(&restored)["status"]["state"], "needs-setup");
    assert_eq!(reply(&restored)["status"]["reason"], "restored-copy");
    assert_eq!(
        reply(&net.command(&c, "device-id", ""))["deviceId"],
        Value::Null,
        "a restored copy has no engine state until it is added back, so it names no device of A's"
    );

    let joined = net.command(
        &c,
        "add-phone",
        &input(json!({"relayUrl": ORIGIN, "token": TOKEN, "password": PASSWORD})),
    );
    assert_eq!(joined.exit, 0, "{}", joined.stderr);
    assert_ne!(
        device_of(&net, &c),
        a_device,
        "the copy's phone has a device id of its own"
    );
    assert_eq!(net.command(&c, "sync", "").exit, 0);
    assert_eq!(snapshot(&c), snapshot(&a), "C ends with A's rows");
}

#[test]
fn a_record_is_upserted_and_deleted_and_recurring_rent_posts_once_a_day() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    let books = net.command(&a, "sql", &input(json!({"sql": BOOKS})));
    assert_eq!(books.exit, 0, "{}", books.stderr);

    let saved = net.command(
        &a,
        "upsert-record",
        &input(json!({
            "kind": "spending",
            "amountSatang": 4200,
            "localDate": "2026-03-04",
            "localTime": "09:15",
            "accountId": "bank_test",
            "categoryId": "cat_test",
            "payeeRaw": "Cafe",
            "note": "saved by the phone",
            "tagIds": []
        })),
    );
    assert_eq!(saved.exit, 0, "{}", saved.stderr);
    let id = reply(&saved)["id"]
        .as_str()
        .expect("a record id")
        .to_string();
    assert_eq!(
        read(
            &a,
            &format!(
                "SELECT note || '|' || CAST(amount_satang AS TEXT) FROM records WHERE id = '{id}'"
            )
        ),
        vec!["saved by the phone|4200".to_string()],
        "the record reads back as it was saved"
    );

    let deleted = net.command(&a, "delete-record", &input(json!({"id": id})));
    assert_eq!(deleted.exit, 0, "{}", deleted.stderr);
    assert_eq!(reply(&deleted), json!({"ok": true}));
    assert!(
        read(&a, &format!("SELECT id FROM records WHERE id = '{id}'")).is_empty(),
        "the record is gone"
    );

    // A monthly rent due on 2026-03-10. The rule is written with sql, as adapter/tests.rs writes its rent rule.
    let rule = net.command(
        &a,
        "sql",
        &input(json!({"sql": "INSERT INTO recurring_rules (id, kind, amount_satang, account_id, payee_raw, tag_ids,
            frequency, next_run_date, active, counts_as_income)
            VALUES ('rule_rent', 'spending', 500000, 'cash', 'Landlord', '[]', 'monthly', '2026-03-10', 1, 1)"})),
    );
    assert_eq!(rule.exit, 0, "{}", rule.stderr);
    let posted = net.command(&a, "post-recurring", &input(json!({"today": "2026-03-10"})));
    assert_eq!(posted.exit, 0, "{}", posted.stderr);
    assert_eq!(reply(&posted), json!({"ok": true, "posted": 1}));
    let due = NaiveDate::from_ymd_opt(2026, 3, 10).unwrap();
    let posting = recurring_posting_id("rule_rent", due);
    assert_eq!(
        read(
            &a,
            &format!("SELECT id FROM records WHERE id = '{posting}'")
        ),
        vec![posting.clone()],
        "the posting is a record"
    );
    let again = net.command(&a, "post-recurring", &input(json!({"today": "2026-03-10"})));
    assert_eq!(again.exit, 0, "{}", again.stderr);
    assert_eq!(reply(&again), json!({"ok": true, "posted": 0}));
}

/// Two phones where B holds A's batch: every one of fifty tags renamed on A, more than a fifth of what B holds, from one author.
fn held_on_b(net: &Net, root: &Root) -> (PathBuf, PathBuf) {
    let (a, b) = (root.phone("a"), root.phone("b"));
    turn_on_with_books(net, &a);
    join_by_password(net, &b);
    let fifty_tags: String = (0..50)
        .map(|i| {
            format!("INSERT INTO tags (id, name, color, disabled, sort_order) VALUES ('tag_h{i:02}', 'Holiday {i}', '#777777', 0, 0);\n")
        })
        .collect();
    assert_eq!(
        net.command(&a, "sql", &input(json!({"sql": fifty_tags})))
            .exit,
        0
    );
    assert_eq!(net.command(&a, "sync", "").exit, 0);
    assert_eq!(net.command(&b, "sync", "").exit, 0);
    let renamed = net.command(
        &a,
        "sql",
        &input(json!({"sql": "UPDATE tags SET name = 'Renamed ' || id WHERE id LIKE 'tag_h%'"})),
    );
    assert_eq!(renamed.exit, 0, "{}", renamed.stderr);
    assert_eq!(net.command(&a, "sync", "").exit, 0);
    assert_eq!(net.command(&b, "sync", "").exit, 0);

    let held = reply(&net.command(&b, "status", ""));
    assert_eq!(held["status"]["state"], "held", "{held}");
    assert_eq!(
        held["status"]["held"],
        json!([{"author": ACCOUNT, "count": 50, "deleted": 0}])
    );
    (a, b)
}

#[test]
fn a_held_batch_waits_for_the_decision_and_a_deny_clears_it() {
    let root = Root::new();
    let net = Net::new();
    let (_a, b) = held_on_b(&net, &root);

    let denied = net.command(&b, "decide", &input(json!({"approve": false})));
    assert_eq!(denied.exit, 0, "{}", denied.stderr);
    let after = reply(&denied);
    assert_eq!(after["status"]["state"], "idle", "{after}");
    assert_eq!(after["status"]["held"], json!([]));
    assert_eq!(
        read(&b, "SELECT name FROM tags WHERE id = 'tag_h00'"),
        vec!["Holiday 0".to_string()],
        "B keeps its own version"
    );
}

#[test]
fn an_approved_held_batch_takes_the_other_phones_changes() {
    let root = Root::new();
    let net = Net::new();
    let (a, b) = held_on_b(&net, &root);

    let approved = net.command(&b, "decide", &input(json!({"approve": true})));
    assert_eq!(approved.exit, 0, "{}", approved.stderr);
    let after = reply(&approved);
    assert_eq!(after["status"]["state"], "idle", "{after}");
    assert_eq!(after["status"]["held"], json!([]));
    assert_eq!(
        read(&b, "SELECT name FROM tags WHERE id = 'tag_h00'"),
        vec!["Renamed tag_h00".to_string()],
        "B takes A's version"
    );
    assert_eq!(snapshot(&b), snapshot(&a), "the phones agree");
}

#[test]
fn a_failing_command_gives_its_fixed_code_and_never_its_text() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    let failed = net.command(
        &a,
        "sql",
        &input(json!({"sql": format!("INSERT INTO no_such_table (note) VALUES ('{MEMO}')")})),
    );
    assert_eq!(failed.exit, 1, "{}", failed.stderr);
    assert_eq!(reply(&failed), json!({"ok": false, "error": "sql-failed"}));
    assert!(
        !failed.stdout.contains(MEMO) && !failed.stderr.contains(MEMO),
        "the SQL's text stays out of the reply and the log"
    );
}

#[test]
fn turning_off_removes_the_keystore_and_keeps_the_records() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    turn_on_with_books(&net, &a);
    let before = snapshot(&a);

    let off = net.command(&a, "turn-off", "");
    assert_eq!(off.exit, 0, "{}", off.stderr);
    assert_eq!(reply(&off), json!({"ok": true}));
    assert!(!a.join(KEYSTORE).exists(), "turn-off removes the keystore");
    assert_eq!(
        reply(&net.command(&a, "status", ""))["status"]["state"],
        "off"
    );
    assert_eq!(
        reply(&net.command(&a, "device-id", ""))["deviceId"],
        Value::Null
    );
    assert_eq!(snapshot(&a), before, "the records stay");

    // With no keys open, a run runs nothing and gives the status it has.
    let synced = net.command(&a, "sync", "");
    assert_eq!(synced.exit, 0, "{}", synced.stderr);
    assert_eq!(reply(&synced)["status"]["state"], "off");
}

#[test]
fn a_bad_command_or_stdin_exits_2_with_usage_and_touches_nothing() {
    let root = Root::new();
    let net = Net::new();
    let dir = root.phone("u");
    let cases = [
        ("no-such-command", ""),
        ("sql", "not json {"),
        (
            "turn-on",
            r#"{"relayUrl":"https://relay.test","password":"Wrong-lantern-8841-zebra","token":5}"#,
        ),
        (
            "turn-on",
            r#"{"relayUrl":"https://relay.test","password":"Wrong-lantern-8841-zebra"}"#,
        ),
        ("upsert-record", r#"{"kind":"spending"}"#),
        ("post-recurring", r#"{"today":"March 10"}"#),
        ("decide", r#"{"approve":"yes"}"#),
        ("sync", "[1, 2]"),
    ];
    for (command, stdin) in cases {
        let outcome = net.command(&dir, command, stdin);
        assert_eq!(outcome.exit, 2, "{command}");
        assert_eq!(
            outcome.stdout, "{\"ok\":false,\"error\":\"usage\"}\n",
            "{command}"
        );
        assert_eq!(
            outcome.stderr.lines().count(),
            1,
            "{command}: one line of reason"
        );
        assert!(
            !outcome.stderr.contains("Wrong-lantern"),
            "{command}: stderr names the password"
        );
        assert!(
            stdin.is_empty() || !outcome.stderr.contains(stdin),
            "{command}: stderr echoes stdin"
        );
    }
    assert!(!dir.exists(), "a usage error opens no database");
    assert_eq!(net.calls(), 0, "a usage error reaches no relay");
}

#[test]
fn an_unreadable_keystore_stops_the_command_and_keeps_the_state() {
    let root = Root::new();
    let net = Net::new();
    let a = root.phone("a");
    turn_on_with_books(&net, &a);
    let blob = fs::read_to_string(a.join(KEYSTORE)).unwrap();

    // A keystore that is a folder cannot be read. The phone must stop, not take the restored-copy path.
    fs::remove_file(a.join(KEYSTORE)).unwrap();
    fs::create_dir(a.join(KEYSTORE)).unwrap();
    let stuck = net.command(&a, "status", "");
    assert_eq!(stuck.exit, 1, "{}", stuck.stderr);
    assert_eq!(
        reply(&stuck),
        json!({"ok": false, "error": "keystore-unreadable"})
    );

    fs::remove_dir(a.join(KEYSTORE)).unwrap();
    fs::write(a.join(KEYSTORE), &blob).unwrap();
    assert_eq!(
        reply(&net.command(&a, "status", ""))["status"]["state"],
        "idle",
        "the state was kept"
    );
}
// ---------------------------------------------------------------------------------------------
// Sharing (ADR 0010): three accounts in process, each with its own phone directory and token.

const TOKEN_A: &str = "token-a";
const TOKEN_B: &str = "token-b";
const TOKEN_C: &str = "token-c";

/// The shared relay with one registered account per token, as the phones' `relayUrl` and token name them.
fn share_net() -> Net {
    Net::with_accounts(&[
        (TOKEN_A, "acct-a"),
        (TOKEN_B, "acct-b"),
        (TOKEN_C, "acct-c"),
    ])
}

/// Runs a command that must succeed, and gives its reply object.
fn ok(net: &Net, dir: &Path, command: &str, stdin: &Value) -> Value {
    let outcome = net.command(dir, command, &input(stdin.clone()));
    assert_eq!(outcome.exit, 0, "{command}: {}", outcome.stderr);
    reply(&outcome)
}

/// Runs a command that must succeed with no stdin, and gives its reply object.
fn ok0(net: &Net, dir: &Path, command: &str) -> Value {
    let outcome = net.command(dir, command, "");
    assert_eq!(outcome.exit, 0, "{command}: {}", outcome.stderr);
    reply(&outcome)
}

/// Runs a command that must fail with the fixed code.
fn fails(net: &Net, dir: &Path, command: &str, stdin: &Value, code: &str) {
    let outcome = net.command(dir, command, &input(stdin.clone()));
    assert_eq!(outcome.exit, 1, "{command}: {}", outcome.stderr);
    assert_eq!(
        reply(&outcome),
        json!({"ok": false, "error": code}),
        "{command}"
    );
}

/// Turns Sync on for one account, with the password every test account shares.
fn turn_on_account(net: &Net, dir: &Path, token: &str) {
    ok(
        net,
        dir,
        "turn-on",
        &json!({"relayUrl": ORIGIN, "token": token, "password": PASSWORD}),
    );
}

/// Writes SQL into a phone, as `phone_tests`' books do.
fn sql(net: &Net, dir: &Path, text: &str) {
    ok(net, dir, "sql", &json!({"sql": text}));
}

/// The safety code `account` shows in a space's members, read on the phone asking.
fn member_code(net: &Net, dir: &Path, space_id: &str, account: &str) -> String {
    let members = ok(net, dir, "members", &json!({"spaceId": space_id}));
    members["members"]
        .as_array()
        .expect("a members list")
        .iter()
        .find(|member| member["accountId"] == account)
        .unwrap_or_else(|| panic!("{account} is a member"))
        ["safetyCode"]
        .as_str()
        .expect("a safety code")
        .to_string()
}

/// One space's view in a phone's `spaces` list.
fn space_view(net: &Net, dir: &Path, space_id: &str) -> Value {
    let spaces = ok0(net, dir, "spaces");
    spaces["spaces"]
        .as_array()
        .expect("a spaces list")
        .iter()
        .find(|space| space["spaceId"] == space_id)
        .unwrap_or_else(|| panic!("space {space_id} is listed"))
        .clone()
}

/// A household with A's books in it, a writer invite sent, and B's join request waiting on A's phone. Gives the two
/// phone directories, the household id, the invite id, the link, B's safety code (which A types to admit) and A's
/// safety code in the household (which B types to accept).
fn household_before_admit(root: &Root, net: &Net) -> (PathBuf, PathBuf, String, String, String, String, String) {
    let (a, b) = (root.phone("a"), root.phone("b"));
    turn_on_account(net, &a, TOKEN_A);
    sql(net, &a, &format!("{BOOKS}{}", padding()));
    ok0(net, &a, "sync");
    let created = ok(
        net,
        &a,
        "space-create",
        &json!({"kind": "household", "name": "Household", "myName": "Ana A"}),
    );
    let household_id = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(net, &a, "sync");
    let invited = ok(
        net,
        &a,
        "invite",
        &json!({"spaceId": household_id, "role": "writer"}),
    );
    let invite_id = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link = invited["link"].as_str().expect("a link").to_string();
    turn_on_account(net, &b, TOKEN_B);
    let joined = ok(
        net,
        &b,
        "join-space",
        &json!({"link": link, "myName": "Bo B"}),
    );
    let b_safety = joined["safetyCode"]
        .as_str()
        .expect("a safety code")
        .to_string();
    let a_code = member_code(net, &a, &household_id, "acct-a");
    (a, b, household_id, invite_id, link, b_safety, a_code)
}

/// A runs `requests` (B's request checks out, with B's name and code) and admits B with B's code.
fn admit_b(net: &Net, a: &Path, invite_id: &str, b_safety: &str) {
    let requests = ok0(net, a, "requests");
    let ready = requests["requests"]
        .as_array()
        .expect("a requests list")
        .iter()
        .find(|request| request["inviteId"] == invite_id)
        .expect("B's request waits")
        .clone();
    assert_eq!(ready["status"], "ready");
    assert_eq!(ready["name"], "Bo B");
    assert_eq!(ready["safetyCode"], b_safety);
    assert_eq!(ready["accountId"], "acct-b");
    ok(
        net,
        a,
        "admit",
        &json!({"inviteId": invite_id, "code": b_safety}),
    );
}

#[test]
fn three_accounts_share_a_household_ledger() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);

    // B's run learns who added it (the inviter's card name, safety code and the role) without syncing the space.
    ok0(&net, &b, "sync");
    let waiting = space_view(&net, &b, &household_id);
    assert_eq!(waiting["kind"], Value::Null, "not readable before the accept");
    assert_eq!(waiting["ledger"], false);
    assert_eq!(waiting["waiting"]["inviterName"], "Ana A");
    assert_eq!(waiting["waiting"]["inviterSafetyCode"], a_code);
    assert_eq!(waiting["waiting"]["role"], "writer");

    let accepted = ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    assert_eq!(accepted["kind"], "household");
    assert_eq!(accepted["role"], "writer");
    assert_eq!(accepted["ledger"], true);
    ok0(&net, &b, "sync");
    assert_eq!(snapshot(&b), snapshot(&a), "B's ledger tables are A's");
    assert!(
        snapshot(&b).contains(&format!("record|rec_spend|{MEMO}|98765")),
        "A's spending record came over"
    );

    // B writes a record in the household; A's next run has it.
    sql(
        &net,
        &b,
        "INSERT INTO records (id, kind, amount_satang, currency, local_date, local_time, account_id, category_id,
            payee_raw, payee_normalized, note, source, parse_status, is_reviewed, category_confirmed, created_at, updated_at)
          VALUES ('rec_b1', 'spending', 1234, 'THB', '2026-01-03', '09:15', 'bank_test', 'cat_test', 'Bakery', 'bakery',
            'bought on B', 'manual', 'ok', 1, 1, '2026-01-03T02:15:00.000Z', '2026-01-03T02:15:00.000Z');",
    );
    ok0(&net, &b, "sync");
    ok0(&net, &a, "sync");
    assert!(
        snapshot(&a).contains(&"record|rec_b1|bought on B|1234".to_string()),
        "B's record reached A: {:?}",
        snapshot(&a)
    );

    // Both phones list the same two members, with names and roles. B syncs once more to pull the card A wrote
    // for it at the admit (A pushed it on the sync that brought B's record).
    ok0(&net, &b, "sync");
    for (dir, you) in [(&a, "acct-a"), (&b, "acct-b")] {
        let members = ok(&net, dir, "members", &json!({"spaceId": household_id}));
        let list = members["members"].as_array().expect("a members list");
        assert_eq!(list.len(), 2, "two members");
        let ana = list
            .iter()
            .find(|member| member["accountId"] == "acct-a")
            .expect("Ana");
        assert_eq!(ana["name"], "Ana A");
        assert_eq!(ana["role"], "owner");
        assert_eq!(ana["you"], you == "acct-a");
        let bo = list
            .iter()
            .find(|member| member["accountId"] == "acct-b")
            .expect("Bo");
        assert_eq!(bo["name"], "Bo B");
        assert_eq!(bo["role"], "writer");
        assert_eq!(bo["you"], you == "acct-b");
    }

    let b_household = space_view(&net, &b, &household_id);
    assert_eq!(b_household["kind"], "household");
    assert_eq!(b_household["name"], "Household");
    assert_eq!(b_household["ledger"], true);
}

#[test]
fn a_summary_space_accepted_as_a_reader_moves_no_ledger() {
    let root = Root::new();
    let net = share_net();
    let (a, c) = (root.phone("a"), root.phone("c"));
    turn_on_account(&net, &a, TOKEN_A);
    let created = ok(
        &net,
        &a,
        "space-create",
        &json!({"kind": "summary", "name": "Summary A", "myName": "Ana A"}),
    );
    let space_id = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(&net, &a, "sync");
    let invited = ok(&net, &a, "invite", &json!({"spaceId": space_id}));
    assert_eq!(invited["role"], "reader", "a summary invite defaults to reader");
    let invite_id = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link = invited["link"].as_str().expect("a link").to_string();

    turn_on_account(&net, &c, TOKEN_C);
    let before = snapshot(&c);
    let joined = ok(
        &net,
        &c,
        "join-space",
        &json!({"link": link, "myName": "Cid C"}),
    );
    let c_safety = joined["safetyCode"]
        .as_str()
        .expect("a safety code")
        .to_string();
    let a_code = member_code(&net, &a, &space_id, "acct-a");
    ok(
        &net,
        &a,
        "admit",
        &json!({"inviteId": invite_id, "code": c_safety}),
    );
    let accepted = ok(
        &net,
        &c,
        "accept",
        &json!({"spaceId": space_id, "code": a_code}),
    );
    assert_eq!(accepted["kind"], "summary");
    assert_eq!(accepted["role"], "reader");
    assert_eq!(accepted["ledger"], false, "a reader's ledger stays put");
    ok0(&net, &c, "sync");
    assert_eq!(snapshot(&c), before, "C's own tables are unchanged");
    let view = space_view(&net, &c, &space_id);
    assert_eq!(view["kind"], "summary");
    assert_eq!(view["ledger"], false);
}

#[test]
fn sharing_refusals_name_their_codes() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, link, b_safety, a_code) =
        household_before_admit(&root, &net);

    // A link to another relay is refused before anything is sent.
    let c = root.phone("c");
    turn_on_account(&net, &c, TOKEN_C);
    let other_relay = link.replace("relay.test", "other.example");
    let calls_before = net.calls();
    fails(
        &net,
        &c,
        "join-space",
        &json!({"link": other_relay, "myName": "Cid C"}),
        "relay-mismatch",
    );
    assert_eq!(net.calls(), calls_before, "nothing reached the relay");

    // A wrong code refuses the admit, and nothing is appended.
    fails(
        &net,
        &a,
        "admit",
        &json!({"inviteId": invite_id, "code": "0000 0000 0000"}),
        "code-mismatch",
    );

    admit_b(&net, &a, &invite_id, &b_safety);

    // A wrong code refuses the accept.
    fails(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": "0000 0000 0000"}),
        "code-mismatch",
    );

    // Accepting into a household with a non-empty ledger is refused, and keeps nothing.
    sql(&net, &c, &format!("{BOOKS}{}", padding()));
    let invited = ok(
        &net,
        &a,
        "invite",
        &json!({"spaceId": household_id, "role": "writer"}),
    );
    let invite2 = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link2 = invited["link"].as_str().expect("a link").to_string();
    let joined = ok(
        &net,
        &c,
        "join-space",
        &json!({"link": link2, "myName": "Cid C"}),
    );
    let c_safety = joined["safetyCode"]
        .as_str()
        .expect("a safety code")
        .to_string();
    ok(
        &net,
        &a,
        "admit",
        &json!({"inviteId": invite2, "code": c_safety}),
    );
    let c_before = snapshot(&c);
    fails(
        &net,
        &c,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
        "join-needs-empty-ledger",
    );
    assert_eq!(snapshot(&c), c_before, "C's tables are as they were");
    let view = space_view(&net, &c, &household_id);
    assert_eq!(view["ledger"], false, "nothing was kept as the ledger space");
    assert_eq!(view["kind"], Value::Null, "no space row was kept");

    // A second household is refused while the ledger is in one.
    fails(
        &net,
        &a,
        "space-create",
        &json!({"kind": "household", "name": "Second", "myName": "Ana A"}),
        "already-in-household",
    );
}

#[test]
fn a_second_phone_of_the_creator_switches_its_ledger_by_the_pointer() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);
    ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    ok0(&net, &b, "sync");
    assert_eq!(snapshot(&b), snapshot(&a));

    // A's second phone joins the account's personal space, as "add this phone" does, and its first run follows
    // the `sync.ledger` pointer another phone of the account wrote.
    let a2 = root.phone("a2");
    ok(
        &net,
        &a2,
        "add-phone",
        &json!({"relayUrl": ORIGIN, "token": TOKEN_A, "password": PASSWORD}),
    );
    ok0(&net, &a2, "sync");
    let view = space_view(&net, &a2, &household_id);
    assert_eq!(view["ledger"], true, "the second phone's ledger is in the household");
    // The pointer is followed after the passes, so the new ledger space itself syncs on the next run.
    ok0(&net, &a2, "sync");
    let view = space_view(&net, &a2, &household_id);
    assert_eq!(view["kind"], "household");
    assert_eq!(snapshot(&a2), snapshot(&a), "the second phone has the same rows");
}

#[test]
fn an_unreadable_ledger_space_warns_and_the_run_still_pulls_the_personal_space() {
    let root = Root::new();
    let net = share_net();
    let (a, a2) = (root.phone("a"), root.phone("a2"));
    turn_on_account(&net, &a, TOKEN_A);
    sql(&net, &a, &format!("{BOOKS}{}", padding()));
    ok0(&net, &a, "sync");
    let created = ok(
        &net,
        &a,
        "space-create",
        &json!({"kind": "household", "name": "Household", "myName": "Ana A"}),
    );
    let household_id = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(&net, &a, "sync");

    // The relay now refuses this device the household's log (403). A second phone of the account follows the
    // pointer only to be refused: the ledger stays in the personal space, the run warns, and the personal space
    // is still pulled (ADR 0010, decision 7).
    net.set_unreadable(&household_id, true);
    ok(
        &net,
        &a2,
        "add-phone",
        &json!({"relayUrl": ORIGIN, "token": TOKEN_A, "password": PASSWORD}),
    );
    let synced = ok0(&net, &a2, "sync");
    let status = &synced["status"];
    assert_ne!(status["state"], "problem", "{status}");
    assert!(
        status["warnings"]
            .as_array()
            .expect("warnings")
            .iter()
            .any(|warning| warning == "ledger-space-unreadable"),
        "the warning: {status}"
    );
    // The household is listed only once kept; the stored ledger space says where the ledger stayed.
    let conn = Connection::open(a2.join(DATABASE)).unwrap();
    let ledger: String = conn
        .query_row("SELECT ledger_space FROM sync_engine WHERE id = 1", [], |row| {
            row.get(0)
        })
        .unwrap();
    let personal_id = ok0(&net, &a2, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();
    assert_eq!(ledger, personal_id, "the ledger stayed in the personal space");
    assert!(
        snapshot(&a2).contains(&format!("record|rec_spend|{MEMO}|98765")),
        "the personal space was pulled all the same: {:?}",
        snapshot(&a2)
    );

    // The pointer was kept: readable again, the next run follows it.
    net.set_unreadable(&household_id, false);
    ok0(&net, &a2, "sync");
    assert_eq!(
        space_view(&net, &a2, &household_id)["ledger"],
        true,
        "the kept pointer switches the ledger once the space can be read"
    );
}

#[test]
fn a_household_creator_pushes_the_household_before_the_pointer() {
    let root = Root::new();
    let net = share_net();
    let a = root.phone("a");
    turn_on_account(&net, &a, TOKEN_A);
    sql(&net, &a, &format!("{BOOKS}{}", padding()));
    ok0(&net, &a, "sync");
    let created = ok(
        &net,
        &a,
        "space-create",
        &json!({"kind": "household", "name": "Household", "myName": "Ana A"}),
    );
    let household_id = created["spaceId"].as_str().expect("a space id").to_string();
    let personal_id = ok0(&net, &a, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();

    net.clear_pushes();
    ok0(&net, &a, "sync");
    let pushes = net.pushes();
    let household_at = pushes
        .iter()
        .position(|space| space == &household_id)
        .expect("the household was pushed to");
    let personal_at = pushes
        .iter()
        .position(|space| space == &personal_id)
        .expect("the personal space was pushed to");
    assert!(
        household_at < personal_at,
        "the household's records go before the pointer in the personal space: {pushes:?}"
    );
}

#[test]
fn accept_refuses_a_second_household_before_any_relay_call() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household1_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);
    ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household1_id, "code": a_code}),
    );
    ok0(&net, &b, "sync");
    assert_eq!(space_view(&net, &b, &household1_id)["ledger"], true);

    // C creates a second household and admits B as a writer.
    let c = root.phone("c");
    turn_on_account(&net, &c, TOKEN_C);
    let created = ok(
        &net,
        &c,
        "space-create",
        &json!({"kind": "household", "name": "Second", "myName": "Cid C"}),
    );
    let household2_id = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(&net, &c, "sync");
    let invited = ok(
        &net,
        &c,
        "invite",
        &json!({"spaceId": household2_id, "role": "writer"}),
    );
    let invite2 = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link2 = invited["link"].as_str().expect("a link").to_string();
    let joined = ok(
        &net,
        &b,
        "join-space",
        &json!({"link": link2, "myName": "Bo B"}),
    );
    let c_code = member_code(&net, &c, &household2_id, "acct-c");
    ok(
        &net,
        &c,
        "admit",
        &json!({
            "inviteId": invite2,
            "code": joined["safetyCode"].as_str().expect("B's safety code"),
        }),
    );
    // B's run learns the writer role for the join; accepting must then refuse before the relay is touched.
    ok0(&net, &b, "sync");
    let calls_before = net.calls();
    fails(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household2_id, "code": c_code}),
        "already-in-household",
    );
    assert_eq!(net.calls(), calls_before, "no relay call was made");

    // Nothing was kept: no space row, no `sync.joined`, and the join row stays.
    let conn = Connection::open(b.join(DATABASE)).unwrap();
    let spaces: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_spaces WHERE space_id = ?1",
            [&household2_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(spaces, 0, "no sync_spaces row was kept");
    let joins: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [&household2_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(joins, 1, "the sync_joins row stays");
    let personal_id = ok0(&net, &b, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();
    let engine_json: String = conn
        .query_row(
            "SELECT engine_json FROM sync_spaces WHERE space_id = ?1",
            [&personal_id],
            |row| row.get(0),
        )
        .unwrap();
    let personal: crate::sync::engine::EngineState = serde_json::from_str(&engine_json).unwrap();
    assert!(
        personal.record("sync.joined", &household2_id).is_none(),
        "no sync.joined was written"
    );
}

#[test]
fn accept_resumes_after_a_failure_halfway() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);

    // The ledger switch fails after the space is kept and `sync.joined` written: the join row must survive for
    // the retry, instead of stranding a join whose space was never finished.
    sql(
        &net,
        &b,
        "CREATE TRIGGER block_switch BEFORE UPDATE OF ledger_space ON sync_engine
         BEGIN SELECT RAISE(ABORT, 'blocked'); END;",
    );
    fails(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
        "store-failed",
    );
    let conn = Connection::open(b.join(DATABASE)).unwrap();
    let kept: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_spaces WHERE space_id = ?1",
            [&household_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(kept, 1, "the space was kept before the failure");
    let joins: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [&household_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(joins, 1, "the join row survived the failure");

    sql(&net, &b, "DROP TRIGGER block_switch;");
    let accepted = ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    assert_eq!(accepted["ledger"], true);
    let ledger: String = conn
        .query_row("SELECT ledger_space FROM sync_engine WHERE id = 1", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(ledger, household_id, "the retry moved the ledger");
    let joins: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [&household_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(joins, 0, "the retry dropped the join row last");

    let personal_id = ok0(&net, &b, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();
    let engine_json: String = conn
        .query_row(
            "SELECT engine_json FROM sync_spaces WHERE space_id = ?1",
            [&personal_id],
            |row| row.get(0),
        )
        .unwrap();
    let personal: crate::sync::engine::EngineState = serde_json::from_str(&engine_json).unwrap();
    let joined_count = personal
        .records
        .iter()
        .filter(|record| record.record_type == "sync.joined" && record.id == household_id)
        .count();
    assert_eq!(joined_count, 1, "sync.joined was written once across both attempts");
    let pointer = personal
        .record("sync.ledger", "ledger")
        .expect("the pointer was written");
    assert!(matches!(
        pointer.fields.get("space_id"),
        Some((JsonValue::Str(named), _)) if named == &household_id
    ));

    ok0(&net, &b, "sync");
    assert_eq!(snapshot(&b), snapshot(&a), "B's ledger tables are A's");
}

#[test]
fn accept_resumes_after_a_failure_after_switching_the_ledger() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);

    // The pointer write fails after `switch_ledger` succeeded: saving the personal space's state is blocked
    // exactly when the state it would save holds a `sync.ledger` record. The ledger has moved, the join row
    // must survive, and no pointer may reach the database.
    sql(
        &net,
        &b,
        "CREATE TRIGGER block_pointer BEFORE UPDATE OF engine_json ON sync_spaces
         WHEN NEW.engine_json LIKE '%sync.ledger%'
         BEGIN SELECT RAISE(ABORT, 'blocked'); END;",
    );
    fails(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
        "store-failed",
    );
    let conn = Connection::open(b.join(DATABASE)).unwrap();
    let ledger: String = conn
        .query_row("SELECT ledger_space FROM sync_engine WHERE id = 1", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(ledger, household_id, "the ledger switched before the failure");
    let joins: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [&household_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(joins, 1, "the join row survived the failure");
    let personal_id: String = conn
        .query_row(
            "SELECT space_id FROM sync_spaces WHERE kind = 'personal'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let engine_json: String = conn
        .query_row(
            "SELECT engine_json FROM sync_spaces WHERE space_id = ?1",
            [&personal_id],
            |row| row.get(0),
        )
        .unwrap();
    let personal: crate::sync::engine::EngineState = serde_json::from_str(&engine_json).unwrap();
    assert!(
        personal.record("sync.ledger", "ledger").is_none(),
        "no pointer reached the database"
    );

    // The retry writes the pointer once, leaves the ledger where the first attempt put it, and drops the join.
    sql(&net, &b, "DROP TRIGGER block_pointer;");
    let accepted = ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    assert_eq!(accepted["ledger"], true);
    let ledger: String = conn
        .query_row("SELECT ledger_space FROM sync_engine WHERE id = 1", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(ledger, household_id, "the ledger stayed where the first attempt put it");
    let joins: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [&household_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(joins, 0, "the retry dropped the join row last");
    let engine_json: String = conn
        .query_row(
            "SELECT engine_json FROM sync_spaces WHERE space_id = ?1",
            [&personal_id],
            |row| row.get(0),
        )
        .unwrap();
    let personal: crate::sync::engine::EngineState = serde_json::from_str(&engine_json).unwrap();
    let pointers: Vec<_> = personal
        .records
        .iter()
        .filter(|record| record.record_type == "sync.ledger" && record.id == "ledger")
        .collect();
    assert_eq!(pointers.len(), 1, "the pointer was written once across both attempts");
    assert!(matches!(
        pointers[0].fields.get("space_id"),
        Some((JsonValue::Str(named), _)) if named == &household_id
    ));

    ok0(&net, &b, "sync");
    assert_eq!(snapshot(&b), snapshot(&a), "B's ledger tables are A's");
}

#[test]
fn a_from_now_admit_rewrites_the_spaces_own_records_for_the_new_member() {
    let root = Root::new();
    let net = share_net();
    let (a, b) = (root.phone("a"), root.phone("b"));
    turn_on_account(&net, &a, TOKEN_A);
    let created = ok(
        &net,
        &a,
        "space-create",
        &json!({"kind": "household", "name": "Household", "myName": "Ana A"}),
    );
    let household_id = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(&net, &a, "sync");
    let invited = ok(
        &net,
        &a,
        "invite",
        &json!({"spaceId": household_id, "role": "writer", "history": "from-now"}),
    );
    let invite_id = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link = invited["link"].as_str().expect("a link").to_string();
    let a_code = member_code(&net, &a, &household_id, "acct-a");

    turn_on_account(&net, &b, TOKEN_B);
    let joined = ok(
        &net,
        &b,
        "join-space",
        &json!({"link": link, "myName": "Bo B"}),
    );
    let b_safety = joined["safetyCode"].as_str().expect("B's safety code");
    ok(
        &net,
        &a,
        "admit",
        &json!({"inviteId": invite_id, "code": b_safety}),
    );
    ok0(&net, &a, "sync");
    ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    ok0(&net, &b, "sync");

    // Bob joined from now on, yet the admit rewrote the space's name and Ana's card under the new epoch.
    let view = space_view(&net, &b, &household_id);
    assert_eq!(view["name"], "Household");
    assert_eq!(view["kind"], "household");
    let members = ok(&net, &b, "members", &json!({"spaceId": household_id}));
    let ana = members["members"]
        .as_array()
        .expect("a members list")
        .iter()
        .find(|member| member["accountId"] == "acct-a")
        .expect("Ana is a member");
    assert_eq!(ana["name"], "Ana A");
}

#[test]
fn a_run_scans_at_most_three_pending_joins_and_never_rescans_a_waiting_one() {
    let root = Root::new();
    let net = share_net();
    let b = root.phone("b");
    turn_on_account(&net, &b, TOKEN_B);

    // Five pending joins (spaces the relay has never heard of, so a scan reads the log and learns nothing),
    // the oldest already waiting, plus one older than seven days with nothing learned yet.
    let day = 24 * 60 * 60 * 1000_i64;
    let now = crate::sync::adapter::now_ms() as i64;
    let space = |i: u32| format!("{i:032x}");
    let mut inserts = String::new();
    inserts.push_str(&format!(
        "INSERT INTO sync_joins VALUES ('{}', NULL, NULL, NULL, 'Bo B', {}, NULL);\n",
        space(0xf0),
        now - 8 * day
    ));
    for i in 0..5_u32 {
        let waiting = if i == 0 {
            "'{\"inviterName\":\"Ana A\",\"inviterSafetyCode\":null,\"role\":\"writer\"}'"
        } else {
            "NULL"
        };
        inserts.push_str(&format!(
            "INSERT INTO sync_joins VALUES ('{}', NULL, NULL, NULL, 'Bo B', {}, {});\n",
            space(0xa0 + i),
            now - (4 - i as i64) * day,
            waiting
        ));
    }
    sql(&net, &b, &inserts);

    net.clear_read_logs();
    ok0(&net, &b, "sync");
    let scanned = net.read_logs_for(&[space(0xf0), space(0xa1), space(0xa2)]);
    assert_eq!(
        scanned,
        vec![space(0xf0), space(0xa1), space(0xa2)],
        "at most three scans, oldest first; the waiting join was not scanned again, and the old join was scanned first"
    );

    let conn = Connection::open(b.join(DATABASE)).unwrap();
    let expired: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [space(0xf0)],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(expired, 0, "the old join was dropped after its scan found no add");
    let joins: i64 = conn
        .query_row("SELECT COUNT(*) FROM sync_joins", [], |row| row.get(0))
        .unwrap();
    assert_eq!(joins, 5, "the five fresh joins stay for later runs");
}

#[test]
fn a_waiting_join_older_than_seven_days_survives_a_run_and_can_still_accept() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);
    // B's run learns the waiting details, then the request is eight days old.
    ok0(&net, &b, "sync");
    let day = 24 * 60 * 60 * 1000_i64;
    let eight_days_ago = crate::sync::adapter::now_ms() as i64 - 8 * day;
    sql(
        &net,
        &b,
        &format!("UPDATE sync_joins SET requested_at = {eight_days_ago} WHERE space_id = '{household_id}'"),
    );

    ok0(&net, &b, "sync");
    let view = space_view(&net, &b, &household_id);
    assert_eq!(
        view["waiting"]["inviterName"], "Ana A",
        "the learned waiting join survived the run: {view}"
    );
    let accepted = ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    assert_eq!(accepted["ledger"], true, "accept still succeeds: {accepted}");
}

#[test]
fn an_old_join_with_no_add_is_dropped_after_its_scan() {
    let root = Root::new();
    let net = share_net();
    let (_a, b, household_id, _invite_id, _link, _b_safety, _a_code) =
        household_before_admit(&root, &net);
    // Bo asked on day 0 and was never admitted. The request is eight days old.
    let day = 24 * 60 * 60 * 1000_i64;
    let eight_days_ago = crate::sync::adapter::now_ms() as i64 - 8 * day;
    sql(
        &net,
        &b,
        &format!("UPDATE sync_joins SET requested_at = {eight_days_ago} WHERE space_id = '{household_id}'"),
    );

    net.clear_read_logs();
    ok0(&net, &b, "sync");
    assert_eq!(
        net.read_logs_for(&[household_id.clone()]),
        vec![household_id.clone()],
        "the old join was scanned before it was dropped"
    );
    let conn = Connection::open(b.join(DATABASE)).unwrap();
    let joins: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
            [&household_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(joins, 0, "the scanned join with no add was dropped");
}

#[test]
fn an_old_join_is_kept_while_its_log_cannot_be_reached() {
    let root = Root::new();
    let net = share_net();
    let (_a, b, household_id, _invite_id, _link, _b_safety, _a_code) =
        household_before_admit(&root, &net);
    let day = 24 * 60 * 60 * 1000_i64;
    let eight_days_ago = crate::sync::adapter::now_ms() as i64 - 8 * day;
    sql(
        &net,
        &b,
        &format!("UPDATE sync_joins SET requested_at = {eight_days_ago} WHERE space_id = '{household_id}'"),
    );
    let joins = |phone: &Path| -> i64 {
        Connection::open(phone.join(DATABASE))
            .unwrap()
            .query_row(
                "SELECT COUNT(*) FROM sync_joins WHERE space_id = ?1",
                [&household_id],
                |row| row.get(0),
            )
            .unwrap()
    };

    // The phone cannot reach the space's log: the scan learns nothing, so the join stays.
    net.set_log_down(&household_id, true);
    ok0(&net, &b, "sync");
    assert_eq!(joins(&b), 1, "an unreachable log keeps the old join");

    // Once the log answers and holds no add for this account, the old join is dropped.
    net.set_log_down(&household_id, false);
    ok0(&net, &b, "sync");
    assert_eq!(joins(&b), 0, "the old join with no add is dropped once its scan finishes");
}

#[test]
fn a_waiting_join_with_no_inviter_name_is_rescanned_and_finds_it_later() {
    let root = Root::new();
    let net = share_net();
    let (a, b) = (root.phone("a"), root.phone("b"));
    turn_on_account(&net, &a, TOKEN_A);
    let created = ok(
        &net,
        &a,
        "space-create",
        &json!({"kind": "household", "name": "Household", "myName": "Ana A"}),
    );
    let household_id = created["spaceId"].as_str().expect("a space id").to_string();
    ok0(&net, &a, "sync");
    let invited = ok(
        &net,
        &a,
        "invite",
        &json!({"spaceId": household_id, "role": "writer", "history": "from-now"}),
    );
    let invite_id = invited["inviteId"].as_str().expect("an invite id").to_string();
    let link = invited["link"].as_str().expect("a link").to_string();
    let a_code = member_code(&net, &a, &household_id, "acct-a");
    turn_on_account(&net, &b, TOKEN_B);
    let joined = ok(
        &net,
        &b,
        "join-space",
        &json!({"link": link, "myName": "Bo B"}),
    );
    let b_safety = joined["safetyCode"].as_str().expect("B's safety code");
    admit_b(&net, &a, &invite_id, b_safety);

    // Ana has admitted Bo but not yet synced, so her rewritten card is not on the relay: Bo's scan learns the
    // code and role, but no name.
    ok0(&net, &b, "sync");
    let waiting = space_view(&net, &b, &household_id)["waiting"].clone();
    assert_eq!(waiting["inviterName"], Value::Null, "no name yet: {waiting}");
    assert_eq!(waiting["inviterSafetyCode"], a_code);
    assert_eq!(waiting["role"], "writer");

    // Once Ana's card is pushed, Bo's next run rescans the nameless waiting join and stores the name.
    ok0(&net, &a, "sync");
    ok0(&net, &b, "sync");
    let waiting = space_view(&net, &b, &household_id)["waiting"].clone();
    assert_eq!(waiting["inviterName"], "Ana A", "the rescan found the name: {waiting}");
    assert_eq!(waiting["inviterSafetyCode"], a_code);
}

#[test]
fn the_pending_join_scans_stop_at_their_own_page_budget_and_the_passes_still_run() {
    let root = Root::new();
    let net = share_net();
    let b = root.phone("b");
    turn_on_account(&net, &b, TOKEN_B);
    sql(&net, &b, &format!("{BOOKS}{}", padding()));
    let personal_id = ok0(&net, &b, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();

    // Three pending joins. The oldest names a space whose log never ends, so its scan alone would spend a
    // run's whole shared pull budget before any pass ran.
    let day = 24 * 60 * 60 * 1000_i64;
    let now = crate::sync::adapter::now_ms() as i64;
    let space = |i: u32| format!("{i:032x}");
    let (endless, second, third) = (space(0xe0), space(0xe1), space(0xe2));
    sql(
        &net,
        &b,
        &format!(
            "INSERT INTO sync_joins VALUES ('{endless}', NULL, NULL, NULL, 'Bo B', {}, NULL);\n\
             INSERT INTO sync_joins VALUES ('{second}', NULL, NULL, NULL, 'Bo B', {}, NULL);\n\
             INSERT INTO sync_joins VALUES ('{third}', NULL, NULL, NULL, 'Bo B', {}, NULL);",
            now - 2 * day,
            now - day,
            now
        ),
    );
    net.set_endless_log(&endless, true);
    net.clear_read_logs();
    net.clear_pulls();

    let synced = ok0(&net, &b, "sync");
    assert_eq!(
        synced["status"]["state"], "idle",
        "the run finished its passes: {synced}"
    );
    assert_eq!(
        net.read_logs_for(&[endless.clone(), second.clone(), third.clone()]),
        vec![endless.clone(); 20],
        "the scans stopped at their own 20-page budget, before the other joins"
    );
    assert!(
        net.pulls().contains(&personal_id),
        "the ledger pass still pulled: {:?}",
        net.pulls()
    );
    let conn = Connection::open(b.join(DATABASE)).unwrap();
    let joins: i64 = conn
        .query_row("SELECT COUNT(*) FROM sync_joins", [], |row| row.get(0))
        .unwrap();
    assert_eq!(joins, 3, "every join waits for a later run, none dropped");

    // With the endless log finite again, the joins the budget skipped are scanned on the next run.
    net.set_endless_log(&endless, false);
    net.clear_read_logs();
    ok0(&net, &b, "sync");
    assert_eq!(
        net.read_logs_for(&[endless.clone(), second.clone(), third.clone()]),
        vec![endless, second, third],
        "the remaining joins were scanned on the next run"
    );
}

#[test]
fn a_refused_ledger_pass_warns_and_the_run_still_pulls_the_personal_space() {
    let root = Root::new();
    let net = share_net();
    let (a, b, household_id, invite_id, _link, b_safety, a_code) =
        household_before_admit(&root, &net);
    admit_b(&net, &a, &invite_id, &b_safety);
    ok(
        &net,
        &b,
        "accept",
        &json!({"spaceId": household_id, "code": a_code}),
    );
    ok0(&net, &b, "sync");
    assert_eq!(snapshot(&b), snapshot(&a), "B settled in the household");
    let personal_id = ok0(&net, &b, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();
    let conn = Connection::open(b.join(DATABASE)).unwrap();

    // The ledger space's pull is refused — 403 unauthorized, then 410 deleted, as after this member was
    // removed. Each run warns, still pulls the personal space, and leaves the ledger where it is.
    for failure in [Failure::Unauthorized, Failure::SpaceDeleted] {
        net.set_pull_failure(&household_id, Some(failure));
        net.clear_pulls();
        let synced = ok0(&net, &b, "sync");
        let status = &synced["status"];
        assert_ne!(status["state"], "problem", "{status}");
        assert!(
            status["warnings"]
                .as_array()
                .expect("warnings")
                .iter()
                .any(|warning| warning == "ledger-space-unreadable"),
            "the warning: {status}"
        );
        assert!(
            net.pulls().contains(&personal_id),
            "the personal pass still pulled: {:?}",
            net.pulls()
        );
        let ledger: String = conn
            .query_row("SELECT ledger_space FROM sync_engine WHERE id = 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(ledger, household_id, "the ledger stayed in the household");
    }
    net.set_pull_failure(&household_id, None);
    assert_eq!(
        snapshot(&b),
        snapshot(&a),
        "B's ledger tables are unchanged throughout"
    );
}

#[test]
fn requests_skips_the_personal_space_and_a_request_it_cannot_clear() {
    let root = Root::new();
    let net = share_net();
    let (a, _b, household_id, invite_id, _link, _b_safety, _a_code) =
        household_before_admit(&root, &net);
    // B's waiting request no longer checks out, so its verdict is `cleared` and listing tries to clear it. The
    // personal space's listing fails too: listing must skip the personal space entirely.
    net.tamper_request(&household_id, &invite_id);
    let personal_id = ok0(&net, &a, "spaces")["spaces"][0]["spaceId"]
        .as_str()
        .expect("the personal space first")
        .to_string();
    net.set_list_invites_fails(&personal_id, true);
    net.set_delete_join_fails(true);
    let listed = ok0(&net, &a, "requests");
    assert!(
        listed["requests"]
            .as_array()
            .expect("a requests list")
            .iter()
            .all(|request| request["inviteId"] != invite_id),
        "the uncleared request is skipped and the listing goes on: {listed}"
    );

    net.set_delete_join_fails(false);
    let listed = ok0(&net, &a, "requests");
    let cleared = listed["requests"]
        .as_array()
        .expect("a requests list")
        .iter()
        .find(|request| request["inviteId"] == invite_id)
        .expect("the cleared request is listed once the clear goes through");
    assert_eq!(cleared["status"], "cleared");
}
