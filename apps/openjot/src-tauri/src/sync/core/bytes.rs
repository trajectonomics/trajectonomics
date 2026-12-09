//! Byte strings, the `‖` concatenation and the random source (ported from
//! `packages/sync-core/src/bytes.ts`). Randomness comes in through [`Random`], so the core never
//! reads an entropy source (ADR 0003, decision 10).

#[cfg(any(test, feature = "sync-harness"))]
use std::collections::VecDeque;

use super::errors::{SyncError, SyncErrorCode};

/// Supplies random bytes. Every function that needs randomness takes one from its caller.
pub trait Random {
    /// The next `n` bytes. A source that cannot supply them returns fewer, and
    /// [`draw_bytes`] reports that as `random-length`.
    fn bytes(&mut self, n: usize) -> Vec<u8>;
}

/// A random source over a fixed stream of bytes, for tests and vectors. Each request takes the
/// next `n` bytes, as the vectors' `random` streams are read; a stream that runs out returns the
/// bytes it has left, so the length check reports `random-length`.
#[cfg(any(test, feature = "sync-harness"))]
#[derive(Clone, Debug, Default)]
pub struct FixedRandom {
    stream: VecDeque<u8>,
}

#[cfg(any(test, feature = "sync-harness"))]
impl FixedRandom {
    /// A source that yields `bytes` in order.
    pub fn new(bytes: &[u8]) -> Self {
        Self {
            stream: bytes.iter().copied().collect(),
        }
    }

    /// A source over the bytes of a hexadecimal string, as the vectors give them.
    pub fn from_hex(hex: &str) -> Result<Self, SyncError> {
        Ok(Self::new(&from_hex(hex)?))
    }

    /// How many bytes the source has not yet yielded. A vector's stream must be used exactly.
    pub fn remaining(&self) -> usize {
        self.stream.len()
    }
}

#[cfg(any(test, feature = "sync-harness"))]
impl Random for FixedRandom {
    fn bytes(&mut self, n: usize) -> Vec<u8> {
        let take = n.min(self.stream.len());
        self.stream.drain(..take).collect()
    }
}

/// Draws `length` bytes from `random` and checks it returned that many (`drawBytes`).
pub fn draw_bytes(random: &mut dyn Random, length: usize) -> Result<Vec<u8>, SyncError> {
    let bytes = random.bytes(length);
    if bytes.len() != length {
        return Err(SyncError::new(
            SyncErrorCode::RandomLength,
            format!("random source must return {length} bytes"),
        ));
    }
    Ok(bytes)
}

/// The UTF-8 bytes of a string. A Rust string is always well formed, so this cannot fail.
pub fn utf8(text: &str) -> Vec<u8> {
    text.as_bytes().to_vec()
}

/// A variable-length string inside a concatenation: its UTF-8 byte length as a u16 big-endian,
/// then the bytes (ADR 0003, decision 3). Labels and fixed-length ids take no prefix.
pub fn length_prefixed(value: &str) -> Result<Vec<u8>, SyncError> {
    let bytes = value.as_bytes();
    let length = u16::try_from(bytes.len()).map_err(|_| {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "a string is longer than 65535 bytes",
        )
    })?;
    Ok(concat(&[&length.to_be_bytes(), bytes]))
}

/// Concatenates byte strings: the one place the spec's `‖` operator is written, so every AAD,
/// signed message and key input is built the same way.
pub fn concat(parts: &[&[u8]]) -> Vec<u8> {
    let length: usize = parts.iter().map(|part| part.len()).sum();
    let mut out = Vec::with_capacity(length);
    for part in parts {
        out.extend_from_slice(part);
    }
    out
}

/// A safe, non-negative integer as four big-endian bytes (`u32BE`). Anything outside
/// 0..=0xFFFFFFFF is `invalid-input`.
pub fn u32be(value: i64) -> Result<Vec<u8>, SyncError> {
    let value = u32::try_from(value).map_err(|_| {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            format!("expected a u32 integer, got {value}"),
        )
    })?;
    Ok(value.to_be_bytes().to_vec())
}

/// Lowercase hexadecimal of a byte string.
pub fn to_hex(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(char::from(DIGITS[usize::from(byte >> 4)]));
        out.push(char::from(DIGITS[usize::from(byte & 0x0f)]));
    }
    out
}

/// Parses hexadecimal of even length, in either case (`fromHex`).
pub fn from_hex(hex: &str) -> Result<Vec<u8>, SyncError> {
    let bad = || {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            "expected an even-length hexadecimal string",
        )
    };
    let digits = hex.as_bytes();
    if digits.len() % 2 != 0 {
        return Err(bad());
    }
    digits
        .chunks_exact(2)
        .map(|pair| match pair {
            [high, low] => {
                Ok((nibble(*high).ok_or_else(bad)? << 4) | nibble(*low).ok_or_else(bad)?)
            }
            _ => Err(bad()),
        })
        .collect()
}

/// Parses lowercase hexadecimal of even length, for hex a relay or another device sent (ADR 0011, decision 4). An
/// uppercase digit is `BadCharacter`. Odd length and a character that is not hex keep [`from_hex`]'s `InvalidInput`,
/// as `fromLowerHex` in `packages/sync-core/src/bytes.ts` does.
pub fn from_lower_hex(hex: &str) -> Result<Vec<u8>, SyncError> {
    let bytes = from_hex(hex)?;
    if hex.bytes().any(|digit| digit.is_ascii_uppercase()) {
        return Err(SyncError::new(
            SyncErrorCode::BadCharacter,
            "expected lowercase hexadecimal",
        ));
    }
    Ok(bytes)
}

fn nibble(digit: u8) -> Option<u8> {
    match digit {
        b'0'..=b'9' => Some(digit - b'0'),
        b'a'..=b'f' => Some(digit - b'a' + 10),
        b'A'..=b'F' => Some(digit - b'A' + 10),
        _ => None,
    }
}

/// Compares two byte strings in full: a length mismatch is unequal, and every byte is compared.
pub fn equal_bytes(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut difference = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        difference |= x ^ y;
    }
    difference == 0
}

/// The bytes as an array of exactly `N` bytes, else `invalid-input`: a key or seed of a fixed size.
pub fn fixed<const N: usize>(name: &str, bytes: &[u8]) -> Result<[u8; N], SyncError> {
    let checked = expect_length(name, bytes, N)?;
    <[u8; N]>::try_from(checked).map_err(|_| {
        SyncError::new(
            SyncErrorCode::InvalidInput,
            format!("{name} must be {N} bytes"),
        )
    })
}

/// Returns `bytes` unchanged when it is exactly `length` long, else `invalid-input` (`expectLength`).
pub fn expect_length<'a>(
    name: &str,
    bytes: &'a [u8],
    length: usize,
) -> Result<&'a [u8], SyncError> {
    if bytes.len() != length {
        return Err(SyncError::new(
            SyncErrorCode::InvalidInput,
            format!("{name} must be {length} bytes, got {}", bytes.len()),
        ));
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn concat_joins_parts_in_order_and_accepts_none() {
        assert_eq!(concat(&[&[1, 2], &[], &[3]]), vec![1, 2, 3]);
        assert!(concat(&[]).is_empty());
    }

    #[test]
    fn u32be_is_big_endian_and_refuses_out_of_range() {
        assert_eq!(u32be(0x0102_0304).unwrap(), vec![1, 2, 3, 4]);
        assert_eq!(u32be(0).unwrap(), vec![0, 0, 0, 0]);
        assert_eq!(u32be(0xffff_ffff).unwrap(), vec![0xff; 4]);
        assert_eq!(u32be(-1).unwrap_err().code, SyncErrorCode::InvalidInput);
        assert_eq!(
            u32be(0x1_0000_0000).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn draw_bytes_returns_the_length_asked_for_and_rejects_a_short_source() {
        let mut source = FixedRandom::new(&[9, 8, 7, 6]);
        assert_eq!(draw_bytes(&mut source, 3).unwrap(), vec![9, 8, 7]);
        let error = draw_bytes(&mut source, 3).unwrap_err();
        assert_eq!(error.code, SyncErrorCode::RandomLength);
        assert_eq!(source.remaining(), 0);
    }

    #[test]
    fn fixed_random_serves_a_stream_in_requests_of_any_size() {
        let mut source = FixedRandom::from_hex("0a0b0c").unwrap();
        assert_eq!(source.bytes(2), vec![0x0a, 0x0b]);
        assert_eq!(source.remaining(), 1);
        assert_eq!(source.bytes(5), vec![0x0c]);
        assert!(source.bytes(1).is_empty());
        assert!(FixedRandom::from_hex("zz").is_err());
        assert_eq!(FixedRandom::default().remaining(), 0);
    }

    #[test]
    fn utf8_encodes_text() {
        assert_eq!(utf8("é"), vec![0xc3, 0xa9]);
        assert!(utf8("").is_empty());
    }

    #[test]
    fn hex_round_trips_in_lowercase_and_reads_either_case() {
        assert_eq!(to_hex(&[0x00, 0xab, 0xff]), "00abff");
        assert_eq!(from_hex("00ABff").unwrap(), vec![0x00, 0xab, 0xff]);
        assert_eq!(from_hex("").unwrap(), Vec::<u8>::new());
    }

    #[test]
    fn hex_refuses_odd_length_and_non_hex_characters() {
        assert_eq!(
            from_hex("abc").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            from_hex("0g").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            from_hex("g0").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
        assert_eq!(
            from_hex("é0").unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn equal_bytes_compares_lengths_and_every_byte() {
        assert!(equal_bytes(&[1, 2], &[1, 2]));
        assert!(!equal_bytes(&[1, 2], &[1, 3]));
        assert!(!equal_bytes(&[1], &[1, 0]));
        assert!(equal_bytes(&[], &[]));
    }

    #[test]
    fn expect_length_returns_the_bytes_or_invalid_input() {
        assert_eq!(expect_length("key", &[1, 2], 2).unwrap(), &[1, 2]);
        let error = expect_length("key", &[1], 2).unwrap_err();
        assert_eq!(error.code, SyncErrorCode::InvalidInput);
        assert!(error.message.contains("key must be 2 bytes"));
    }

    #[test]
    fn length_prefixed_writes_a_u16_then_the_bytes_and_refuses_past_65535() {
        assert_eq!(length_prefixed("ab").unwrap(), vec![0, 2, b'a', b'b']);
        assert_eq!(length_prefixed("").unwrap(), vec![0, 0]);
        let at_limit = "x".repeat(0xffff);
        let prefixed = length_prefixed(&at_limit).unwrap();
        assert_eq!(&prefixed[..2], &[0xff, 0xff]);
        let over = "x".repeat(0x1_0000);
        assert_eq!(
            length_prefixed(&over).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn length_prefix_keeps_abc6_and_5536_apart_from_abc_and_65536() {
        let first = concat(&[&length_prefixed("abc6").unwrap(), &utf8("5536:3:1")]);
        let second = concat(&[&length_prefixed("abc").unwrap(), &utf8("65536:3:1")]);
        assert_ne!(first, second);
    }
}
