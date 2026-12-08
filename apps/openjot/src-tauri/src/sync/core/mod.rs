//! The pure core of the OpenJot sync client (OpenJot ADR 0024, decision 1). It is a port of
//! `packages/sync-core/src`, one Rust file per TypeScript module, with the same function names in
//! snake_case and the same error codes, so a reviewer can read the two side by side.
//!
//! The core does no I/O, reads no clock and draws no entropy. Randomness comes in through the
//! [`bytes::Random`] trait, and time as `now_ms`, which later PRs add. Input from a relay or a
//! vector returns an error and never panics. Rust and TypeScript share the vectors in
//! `packages/sync-core/vectors/`, which this crate reads in place, and never share code.

pub mod bundle;
pub mod bytes;
pub mod change;
pub mod ed25519;
pub mod envelope;
pub mod errors;
pub mod hpke;
pub mod identity;
pub mod jcs;
pub mod labels;
pub mod password;
pub mod password_wrap;
pub mod record;
pub mod record_plaintext;
pub mod recovery_key;
pub mod suite;
pub mod wraps;

#[cfg(test)]
mod vectors;
