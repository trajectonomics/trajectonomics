//! The pure core of the OpenJot sync client (OpenJot ADR 0024, decision 1). It is a port of
//! `packages/sync-core/src`, one Rust file per TypeScript module, with the same function names in
//! snake_case and the same error codes, so a reviewer can read the two side by side.
//!
//! The core does no I/O, reads no clock and draws no entropy. Randomness comes in through the
//! [`bytes::Random`] trait, and time as a `now_ms` argument (see [`clock`]). Input from a relay or a
//! vector returns an error and never panics. Rust and TypeScript share the vectors in
//! `packages/sync-core/vectors/`, which this crate reads in place, and never share code.

pub mod base64url;
pub mod bundle;
pub mod bytes;
pub mod cause;
pub mod cause_concern;
pub mod cause_state;
pub mod change;
pub mod clock;
pub mod convert;
pub mod currencies;
pub mod deletion;
pub mod ed25519;
pub mod envelope;
pub mod errors;
pub mod hold;
pub mod hpke;
pub mod identity;
pub mod invite;
pub mod invite_binding;
pub mod invite_card;
pub mod invite_link;
pub mod jcs;
pub mod json_read;
pub mod kit_auth;
pub mod kit_link;
pub mod key_change_request;
pub mod labels;
pub mod ledger;
pub mod ledger_account;
pub mod ledger_legs;
pub mod ledger_problem;
pub mod ledger_validate;
pub mod log_author;
pub mod log_author_seal;
pub mod log_body;
pub mod log_draft;
pub mod log_entry;
pub mod log_envelopes;
pub mod log_plan;
pub mod log_plan_more;
pub mod log_replay;
pub mod log_resign;
pub mod log_rules;
pub mod log_seal;
pub mod log_shape;
pub mod log_state;
pub mod merge;
pub mod order;
pub mod password;
pub mod password_wrap;
pub mod record;
pub mod record_plaintext;
pub mod recovery_key;
pub mod relay_origin;
pub mod shape;
pub mod share_fields;
pub mod share_name;
pub mod share_records;
pub mod share_summary;
pub mod state_hash;
pub mod suite;
pub mod validity;
pub mod wire_bytes;
pub mod wire_deletion;
pub mod wire_fields;
pub mod wire_invite;
pub mod wire_invite_fields;
pub mod wire_join;
pub mod wire_limits;
pub mod wire_log;
pub mod wire_pull;
pub mod wire_pull_response;
pub mod wire_push;
pub mod wraps;

// The public names of `packages/sync-core/src/public-spaces.ts` and `public-ledger.ts`, in snake_case.
// Three TypeScript names have no counterpart: `ReplayResult` is the `Result` that `replay_log` returns,
// `AccountType` and `Leg` are JSON here, and the `MINOR_DIGITS` table is `ledger::minor_digits_of`.
pub use base64url::{from_base64url, to_base64url};
pub use cause::{CauseClaim, check_cause};
pub use clock::{
    Clock, ParsedClock, Receive, compare_clocks, format_clock, parse_clock, receive, tick,
};
pub use deletion::{
    DeletionCheck, DeletionNotice, DeletionProblem, check_deletion_notice, deletion_message,
    sign_deletion_notice, verify_deletion_notice,
};
pub use hold::{Incoming, PullState, should_hold};
pub use ledger::{AccountIndex, AccountInfo};
pub use ledger_account::validate_account;
pub use ledger_problem::{Problem, ProblemCode, Validation};
pub use ledger_validate::validate_transaction;
pub use log_entry::{
    GENESIS_PREV_HASH, LogEntry, UnsignedEntry, entry_hash, entry_message, sign_entry, unsigned_of,
    verify_entry,
};
pub use log_envelopes::{Envelope, SEALED_BYTES, envelopes_hash, envelopes_valid};
pub use log_replay::{Remembered, ReplayFailure, ReplayOptions, replay_log};
pub use log_rules::{KINDS, Kind, ROLES, Role, can_write, is_administrator, takes_right_away};
pub use log_state::{Commitment, LogState, Member, PublicKeys, ReplayProblem, member_of};
pub use merge::{FieldValue, MergeResult, RecordState, merge_records, set_field, values_of};
pub use shape::{Shape, shape_of};
pub use state_hash::state_hash;
pub use validity::{ChangeClaim, Validity, check_change, current_key_of};
pub use wire_deletion::validate_deletion;
pub use wire_fields::{WireCode, WireFailure, WireResult};
pub use wire_limits::WIRE_LIMITS;
pub use wire_log::{LogAppendRequest, validate_log_append};
pub use wire_pull::{PullRequest, validate_pull};
pub use wire_pull_response::{PullResponse, PulledChange, validate_pull_response};
pub use wire_push::{PushAccepted, PushChange, PushRequest, PushStale, validate_push};

// The vector harness (the tests that replay `packages/sync-core/vectors/`) and the differential's oracle
// (`sync-oracle`, which answers through `oracle::answer`). The app's own builds never compile either.
#[cfg(any(test, feature = "sync-harness"))]
pub mod oracle;
#[cfg(any(test, feature = "sync-harness"))]
pub mod vectors;
