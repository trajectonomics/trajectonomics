//! The recovery key as people write it (ported from `packages/sync-core/src/recovery-key.ts`;
//! ADR 0003, decision 6). The 256-bit key and a 24-bit check, the first three bytes of its SHA-256,
//! make 280 bits, written as 56 Crockford base32 characters in 14 groups of four. A typo fails the
//! check before it is ever tried as a key.

use zeroize::Zeroizing;

use super::bytes::{concat, equal_bytes, expect_length};
use super::errors::{SyncError, SyncErrorCode};
use super::suite::sha256;

/// Crockford base32: no I, L, O or U. Decoding also takes O as 0 and I or L as 1.
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const KEY_BYTES: usize = 32;
const CHECK_BYTES: usize = 3;
const CHARACTERS: usize = 56;
const GROUP: usize = 4;

/// The first three bytes of SHA-256 of the key: the check that makes a typo detectable.
pub fn recovery_check(key: &[u8]) -> Vec<u8> {
    sha256(key).into_iter().take(CHECK_BYTES).collect()
}

/// Writes a 32-byte key as 56 Crockford base32 characters in 14 groups of four, separated by `-`.
pub fn encode_recovery_key(key: &[u8]) -> Result<String, SyncError> {
    expect_length("recovery key", key, KEY_BYTES)?;
    let bits = Zeroizing::new(concat(&[key, &recovery_check(key)]));
    let mut text = String::with_capacity(CHARACTERS + CHARACTERS / GROUP);
    for index in 0..CHARACTERS {
        let value = read_five_bits(&bits, index * 5);
        text.push(char::from(
            ALPHABET.get(usize::from(value)).copied().unwrap_or(b'0'),
        ));
        if (index + 1) % GROUP == 0 && index + 1 < CHARACTERS {
            text.push('-');
        }
    }
    Ok(text)
}

/// Reads a recovery key a person typed. Whitespace and `-` are ignored, lowercase is accepted, and
/// the Crockford aliases are mapped. Input that cannot be a key is `bad-length` (the wrong count of
/// characters) or `bad-character`. A key whose 24-bit check fails is `bad-check`.
pub fn decode_recovery_key(text: &str) -> Result<Zeroizing<Vec<u8>>, SyncError> {
    // Each copy holds the whole key, so each is sized once and wiped when dropped.
    let mut kept = Zeroizing::new(String::with_capacity(text.len()));
    kept.extend(
        text.chars()
            .filter(|character| !is_js_whitespace(*character) && *character != '-'),
    );
    let mut cleaned = Zeroizing::new(String::with_capacity(kept.len().saturating_mul(3)));
    cleaned.extend(kept.chars().flat_map(char::to_uppercase));
    let mut units = Zeroizing::new(Vec::with_capacity(cleaned.len()));
    units.extend(cleaned.encode_utf16());
    if units.len() != CHARACTERS {
        return Err(SyncError::new(
            SyncErrorCode::BadLength,
            format!("a recovery key has {CHARACTERS} characters"),
        ));
    }
    let mut bits = Zeroizing::new(vec![0u8; KEY_BYTES + CHECK_BYTES]);
    for (index, unit) in units.iter().enumerate() {
        let value = alphabet_value(*unit).ok_or_else(|| {
            SyncError::new(
                SyncErrorCode::BadCharacter,
                "a recovery key has an invalid character",
            )
        })?;
        write_five_bits(&mut bits, index * 5, value);
    }
    let key = Zeroizing::new(bits.iter().take(KEY_BYTES).copied().collect::<Vec<u8>>());
    let check: Vec<u8> = bits.iter().skip(KEY_BYTES).copied().collect();
    if !equal_bytes(&check, &recovery_check(&key)) {
        return Err(SyncError::new(
            SyncErrorCode::BadCheck,
            "the recovery key does not match its check",
        ));
    }
    Ok(key)
}

/// The five-bit value of an alphabet character, after the Crockford aliases. `None` for a unit
/// outside the alphabet, which includes every non-ASCII code unit.
fn alphabet_value(unit: u16) -> Option<u8> {
    let canonical = match unit {
        0x4f => 0x30,        // O reads as 0
        0x49 | 0x4c => 0x31, // I and L read as 1
        other => other,
    };
    ALPHABET
        .iter()
        .position(|letter| u16::from(*letter) == canonical)
        .and_then(|position| u8::try_from(position).ok())
}

/// The whitespace `\s` matches in JavaScript, which is not the same set as Rust's `char::is_whitespace`.
fn is_js_whitespace(character: char) -> bool {
    matches!(
        character,
        '\t' | '\n' | '\u{0b}' | '\u{0c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
    )
}

fn read_five_bits(bytes: &[u8], offset: usize) -> u8 {
    let mut value = 0u8;
    for bit in 0..5 {
        let position = offset + bit;
        let byte = bytes.get(position >> 3).copied().unwrap_or(0);
        value = (value << 1) | ((byte >> (7 - (position & 7))) & 1);
    }
    value
}

fn write_five_bits(bytes: &mut [u8], offset: usize, value: u8) {
    for bit in 0..5 {
        let position = offset + bit;
        let set = (value >> (4 - bit)) & 1;
        let shift = 7 - (position & 7);
        if let Some(byte) = bytes.get_mut(position >> 3) {
            *byte = (*byte & !(1 << shift)) | (set << shift);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::bytes::to_hex;
    use super::*;

    const KEY: [u8; 32] = [
        0x8d, 0xe2, 0xbc, 0x8d, 0x02, 0xe9, 0xe3, 0xf7, 0xca, 0x4a, 0x3c, 0x81, 0xe4, 0x00, 0x11,
        0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x01,
        0x02, 0x03,
    ];

    #[test]
    fn writes_56_characters_in_14_groups_of_four_separated_by_dashes() {
        let text = encode_recovery_key(&KEY).unwrap();
        assert_eq!(text.len(), 56 + 13);
        let groups: Vec<&str> = text.split('-').collect();
        assert_eq!(groups.len(), 14);
        assert!(groups.iter().all(|group| group.len() == 4));
        assert!(
            text.chars()
                .all(|c| c == '-' || ALPHABET.contains(&(c as u8)))
        );
    }

    #[test]
    fn round_trips_every_key_it_encodes() {
        for seed in 0..16u8 {
            let key = [seed.wrapping_mul(37); 32];
            let text = encode_recovery_key(&key).unwrap();
            assert_eq!(*decode_recovery_key(&text).unwrap(), key.to_vec());
        }
    }

    #[test]
    fn the_check_is_the_first_three_bytes_of_sha256_of_the_key() {
        assert_eq!(recovery_check(&KEY), sha256(&KEY)[..3].to_vec());
    }

    #[test]
    fn refuses_a_key_that_is_not_32_bytes() {
        assert_eq!(
            encode_recovery_key(&[0u8; 31]).unwrap_err().code,
            SyncErrorCode::InvalidInput
        );
    }

    #[test]
    fn accepts_lowercase_spaces_missing_dashes_and_the_crockford_aliases() {
        let text = encode_recovery_key(&KEY).unwrap();
        let lowered = text.to_lowercase().replace('-', " ");
        assert_eq!(*decode_recovery_key(&lowered).unwrap(), KEY.to_vec());
        let no_dashes = text.replace('-', "");
        assert_eq!(*decode_recovery_key(&no_dashes).unwrap(), KEY.to_vec());
        let with_js_space = format!("\u{3000}{}", text.replace('-', "\u{a0}"));
        assert_eq!(*decode_recovery_key(&with_js_space).unwrap(), KEY.to_vec());
    }

    #[test]
    fn the_i_and_l_aliases_read_as_1_and_the_o_alias_as_0() {
        let text = encode_recovery_key(&KEY).unwrap();
        for alias in ["I", "L"] {
            let aliased = text.replace('1', alias);
            assert_eq!(*decode_recovery_key(&aliased).unwrap(), KEY.to_vec());
        }
        let oh = text.replace('0', "O");
        assert_eq!(*decode_recovery_key(&oh).unwrap(), KEY.to_vec());
    }

    #[test]
    fn catches_a_single_character_typo_with_the_check() {
        let text = encode_recovery_key(&KEY).unwrap();
        let mut typo = text.clone().into_bytes();
        let first = typo.iter().position(|byte| *byte != b'-').unwrap();
        typo[first] = if typo[first] == b'2' { b'3' } else { b'2' };
        let typo = String::from_utf8(typo).unwrap();
        assert_eq!(
            decode_recovery_key(&typo).unwrap_err().code,
            SyncErrorCode::BadCheck
        );
    }

    #[test]
    fn refuses_the_wrong_number_of_characters() {
        let text = encode_recovery_key(&KEY).unwrap();
        let short = &text[1..];
        assert_eq!(
            decode_recovery_key(short).unwrap_err().code,
            SyncErrorCode::BadLength
        );
        assert_eq!(
            decode_recovery_key("").unwrap_err().code,
            SyncErrorCode::BadLength
        );
    }

    #[test]
    fn refuses_a_letter_that_is_not_in_the_alphabet() {
        let text = encode_recovery_key(&KEY).unwrap();
        let bad = format!("U{}", &text[1..]);
        assert_eq!(
            decode_recovery_key(&bad).unwrap_err().code,
            SyncErrorCode::BadCharacter
        );
        let non_ascii = format!("é{}", &text[1..]);
        assert_eq!(
            decode_recovery_key(&non_ascii).unwrap_err().code,
            SyncErrorCode::BadCharacter
        );
    }

    #[test]
    fn a_surrogate_pair_counts_as_two_characters_as_javascript_counts_them() {
        // 55 ASCII characters and one astral character are 57 UTF-16 units, so the length is wrong.
        let text = format!("{}{}", "0".repeat(55), "\u{1f600}");
        assert_eq!(
            decode_recovery_key(&text).unwrap_err().code,
            SyncErrorCode::BadLength
        );
    }

    #[test]
    fn the_js_whitespace_set_is_the_one_javascript_uses() {
        assert!(is_js_whitespace('\u{feff}'));
        assert!(is_js_whitespace('\u{000b}'));
        assert!(!is_js_whitespace('\u{0085}'));
        assert!(!is_js_whitespace('x'));
    }

    #[test]
    fn encodes_a_known_key_to_its_fixed_text() {
        assert_eq!(to_hex(&KEY[..4]), "8de2bc8d");
        let text = encode_recovery_key(&KEY).unwrap();
        assert_eq!(&text[..4], "HQHB");
    }
}
