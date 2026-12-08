//! Every failure the sync core reports (ported from `packages/sync-core/src/errors.ts`).
//! Callers branch on `code`, never on the message, and `as_str` gives the TypeScript spelling
//! that the shared vectors carry.

use std::fmt;

/// The codes of `SyncErrorCode` in errors.ts, one for one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SyncErrorCode {
    /// An argument has the wrong shape, length or range.
    InvalidInput,
    /// The caller's random source returned the wrong number of bytes.
    RandomLength,
    /// A recovery key with the wrong number of characters.
    BadLength,
    /// A recovery key with a character outside the alphabet.
    BadCharacter,
    /// A recovery key whose 24-bit check does not match.
    BadCheck,
    /// A ciphertext starts with a suite byte this code does not know.
    UnsupportedSuite,
    /// A sealed value is shorter than its own framing.
    CiphertextTooShort,
    /// An AEAD or HPKE open failed: a wrong key, a wrong AAD or tampering.
    AuthenticationFailed,
    /// Stored Argon2id parameters are outside the range a device uses.
    Argon2Params,
    /// A value outside the JCS subset (ADR 0003, decision 4).
    InvalidJsonValue,
    /// A decrypted record does not have the shape of a record.
    InvalidPlaintext,
    /// A decrypted record's type and id do not reproduce its blind id.
    BlindIdMismatch,
    /// A key does not match its epoch's key commitment.
    CommitmentMismatch,
    /// A hybrid logical clock is not in the clock format.
    InvalidClock,
    /// A currency code has no minor-unit count.
    UnknownCurrency,
}

impl SyncErrorCode {
    /// The code's TypeScript spelling, the string the vectors record as `{ "error": ... }`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::InvalidInput => "invalid-input",
            Self::RandomLength => "random-length",
            Self::BadLength => "bad-length",
            Self::BadCharacter => "bad-character",
            Self::BadCheck => "bad-check",
            Self::UnsupportedSuite => "unsupported-suite",
            Self::CiphertextTooShort => "ciphertext-too-short",
            Self::AuthenticationFailed => "authentication-failed",
            Self::Argon2Params => "argon2-params",
            Self::InvalidJsonValue => "invalid-json-value",
            Self::InvalidPlaintext => "invalid-plaintext",
            Self::BlindIdMismatch => "blind-id-mismatch",
            Self::CommitmentMismatch => "commitment-mismatch",
            Self::InvalidClock => "invalid-clock",
            Self::UnknownCurrency => "unknown-currency",
        }
    }
}

/// A failure of the sync core: a code to branch on, and a message for a person reading a log.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SyncError {
    pub code: SyncErrorCode,
    pub message: String,
}

impl SyncError {
    pub fn new(code: SyncErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl fmt::Display for SyncError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code.as_str(), self.message)
    }
}

impl std::error::Error for SyncError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_code_has_its_typescript_spelling() {
        let pairs = [
            (SyncErrorCode::InvalidInput, "invalid-input"),
            (SyncErrorCode::RandomLength, "random-length"),
            (SyncErrorCode::BadLength, "bad-length"),
            (SyncErrorCode::BadCharacter, "bad-character"),
            (SyncErrorCode::BadCheck, "bad-check"),
            (SyncErrorCode::UnsupportedSuite, "unsupported-suite"),
            (SyncErrorCode::CiphertextTooShort, "ciphertext-too-short"),
            (SyncErrorCode::AuthenticationFailed, "authentication-failed"),
            (SyncErrorCode::Argon2Params, "argon2-params"),
            (SyncErrorCode::InvalidJsonValue, "invalid-json-value"),
            (SyncErrorCode::InvalidPlaintext, "invalid-plaintext"),
            (SyncErrorCode::BlindIdMismatch, "blind-id-mismatch"),
            (SyncErrorCode::CommitmentMismatch, "commitment-mismatch"),
            (SyncErrorCode::InvalidClock, "invalid-clock"),
            (SyncErrorCode::UnknownCurrency, "unknown-currency"),
        ];
        for (code, text) in pairs {
            assert_eq!(code.as_str(), text);
        }
    }

    #[test]
    fn display_names_the_code_then_the_message() {
        let error = SyncError::new(SyncErrorCode::InvalidInput, "a key must be 32 bytes");
        assert_eq!(error.to_string(), "invalid-input: a key must be 32 bytes");
        assert_eq!(error.code, SyncErrorCode::InvalidInput);
    }
}
