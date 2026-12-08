//! Unpadded base64url (RFC 4648 §5), the encoding of every binary field on the wire (ADR 0002,
//! decision 5). Ported from `packages/sync-core/src/base64url.ts`.

/// The unpadded base64url text of some bytes.
pub fn to_base64url(bytes: &[u8]) -> String {
    let mut out = String::new();
    for chunk in bytes.chunks(3) {
        let mut value = 0u32;
        for (index, byte) in chunk.iter().enumerate() {
            value |= u32::from(*byte) << (16 - 8 * index);
        }
        // A chunk of one byte writes two characters, of two writes three, and of three writes four.
        for position in 0..=chunk.len() {
            out.push(symbol_of((value >> (18 - 6 * position)) & 63));
        }
    }
    out
}

/// The character of a 6-bit digit, from the base64url alphabet.
fn symbol_of(digit: u32) -> char {
    match digit {
        0..=25 => char::from(b'A' + digit as u8),
        26..=51 => char::from(b'a' + (digit - 26) as u8),
        52..=61 => char::from(b'0' + (digit - 52) as u8),
        62 => '-',
        _ => '_',
    }
}

/// The bytes of an unpadded base64url text, or `None` unless the text is exactly the canonical
/// encoding of those bytes. The canonical check refuses non-zero padding bits, so each byte string
/// has one spelling.
pub fn from_base64url(text: &str) -> Option<Vec<u8>> {
    let mut accumulator = 0u32;
    let mut bits = 0u32;
    let mut out = Vec::new();
    for character in text.chars() {
        let value = digit_of(character)?;
        accumulator = ((accumulator << 6) | value) & 0x00ff_ffff;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((accumulator >> bits) & 0xff) as u8);
        }
    }
    (to_base64url(&out) == text).then_some(out)
}

fn digit_of(character: char) -> Option<u32> {
    match character {
        'A'..='Z' => Some(u32::from(character) - u32::from('A')),
        'a'..='z' => Some(u32::from(character) - u32::from('a') + 26),
        '0'..='9' => Some(u32::from(character) - u32::from('0') + 52),
        '-' => Some(62),
        '_' => Some(63),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_without_padding_and_round_trips() {
        assert_eq!(to_base64url(&[]), "");
        assert_eq!(to_base64url(&[0xff]), "_w");
        assert_eq!(to_base64url(&[0xff, 0xfe]), "__4");
        assert_eq!(to_base64url(&[0xfb, 0xff, 0xbf]), "-_-_");
        for length in 0..40u8 {
            let bytes: Vec<u8> = (0..length).map(|i| i.wrapping_mul(37)).collect();
            let text = to_base64url(&bytes);
            assert_eq!(from_base64url(&text), Some(bytes));
        }
    }

    #[test]
    fn refuses_a_character_outside_the_alphabet_and_padding() {
        assert_eq!(from_base64url("_w="), None);
        assert_eq!(from_base64url("+w"), None);
        assert_eq!(from_base64url("\u{e9}w"), None);
    }

    #[test]
    fn refuses_a_non_canonical_spelling() {
        // "AB" carries one byte whose last four bits are not zero, so its only spelling is "AA".
        assert_eq!(from_base64url("AA"), Some(vec![0]));
        assert_eq!(from_base64url("AB"), None);
        // A single character holds no whole byte.
        assert_eq!(from_base64url("A"), None);
    }
}
